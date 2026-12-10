import type { LngLat } from '../lib/geodesy';

/**
 * Relevo da planta: grade de altitudes a partir dos Terrain Tiles (AWS Open Data, codificação "terrarium",
 * base SRTM ~30 m no Brasil) e curvas de nível por marching squares — desenhadas como vetores no PDF.
 */
export const TERRARIUM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const RELIEF_SOURCE = 'Altitudes: SRTM (NASA), via Terrain Tiles/AWS Open Data — resolução ~30 m, precisão vertical de alguns metros; não substitui levantamento topográfico';

/** Altitude (m) codificada no pixel terrarium. */
export const decodeTerrarium = (r: number, g: number, b: number) => r * 256 + g + b / 256 - 32768;

const TILE = 256;
const EARTH_CIRCUMFERENCE_M = 40_075_016.686;
const lngToX = (lng: number, z: number) => ((lng + 180) / 360) * TILE * 2 ** z;
const latToY = (lat: number, z: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE * 2 ** z;
};
const xToLng = (x: number, z: number) => (x / (TILE * 2 ** z)) * 360 - 180;
const yToLat = (y: number, z: number) => {
  const n = Math.PI - (2 * Math.PI * y) / (TILE * 2 ** z);
  return (180 / Math.PI) * Math.atan(Math.sinh(n));
};

export interface ElevationGrid {
  width: number;
  height: number;
  values: Float32Array;
  /** Converte posição na grade (colunas, linhas, fracionárias) para lng/lat. */
  toLngLat: (gx: number, gy: number) => LngLat;
  /** Tamanho da célula no terreno (m) na linha `gy` (Web Mercator: encolhe com a latitude). */
  cellSizeM: (gy: number) => number;
  min: number;
  max: number;
  zoom: number;
}

/** Zoom dos tiles de altitude: ~700 px na maior dimensão, entre 8 e 13 (acima de 13 só interpolaria o SRTM). */
export function elevationZoom(bounds: [number, number, number, number]) {
  const [w, s, e, n] = bounds;
  for (let z = 13; z >= 8; z--) {
    const px = Math.max(lngToX(e, z) - lngToX(w, z), latToY(s, z) - latToY(n, z));
    if (px <= 900) return z;
  }
  return 8;
}

/** Monta a grade de altitudes que cobre `bounds` (oeste, sul, leste, norte). Baixa no máximo 64 tiles. */
export async function fetchElevationGrid(bounds: [number, number, number, number], fetchTile: (z: number, x: number, y: number) => Promise<ImageData> = loadTerrariumTile): Promise<ElevationGrid> {
  const z = elevationZoom(bounds);
  const [w, s, e, n] = bounds;
  const x0 = Math.floor(lngToX(w, z)), x1 = Math.ceil(lngToX(e, z));
  const y0 = Math.floor(latToY(n, z)), y1 = Math.ceil(latToY(s, z));
  const tx0 = Math.floor(x0 / TILE), tx1 = Math.floor((x1 - 1) / TILE), ty0 = Math.floor(y0 / TILE), ty1 = Math.floor((y1 - 1) / TILE);
  if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) > 64) throw new Error('Área grande demais para o relevo nesta escala');
  const width = x1 - x0, height = y1 - y0;
  const values = new Float32Array(width * height);
  const jobs: Promise<void>[] = [];
  for (let tx = tx0; tx <= tx1; tx++) {
    for (let ty = ty0; ty <= ty1; ty++) {
      jobs.push(fetchTile(z, tx, ty).then((img) => {
        for (let py = 0; py < TILE; py++) {
          const gy = ty * TILE + py - y0;
          if (gy < 0 || gy >= height) continue;
          for (let px = 0; px < TILE; px++) {
            const gx = tx * TILE + px - x0;
            if (gx < 0 || gx >= width) continue;
            const i = (py * TILE + px) * 4;
            values[gy * width + gx] = decodeTerrarium(img.data[i], img.data[i + 1], img.data[i + 2]);
          }
        }
      }));
    }
  }
  await Promise.all(jobs);
  const smooth = blur(values, width, height);
  let min = Infinity, max = -Infinity;
  for (const v of smooth) { if (v < min) min = v; if (v > max) max = v; }
  return {
    width, height, values: smooth, min, max, zoom: z,
    toLngLat: (gx, gy) => [xToLng(x0 + gx + 0.5, z), yToLat(y0 + gy + 0.5, z)],
    cellSizeM: (gy) => (EARTH_CIRCUMFERENCE_M * Math.cos((yToLat(y0 + gy + 0.5, z) * Math.PI) / 180)) / (TILE * 2 ** z),
  };
}

async function loadTerrariumTile(z: number, x: number, y: number): Promise<ImageData> {
  const res = await fetch(TERRARIUM_URL.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)));
  if (!res.ok) throw new Error(`Altitudes indisponíveis (HTTP ${res.status})`);
  const bmp = await createImageBitmap(await res.blob());
  const canvas = new OffscreenCanvas(TILE, TILE);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, TILE, TILE);
}

/** Suavização 3×3 (tira o serrilhado do SRTM sem deslocar as curvas). */
export function blur(v: Float32Array, w: number, h: number) {
  const out = new Float32Array(v.length);
  const k = [1, 2, 1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0, wt = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const kw = k[dx + 1] * k[dy + 1];
          sum += v[yy * w + xx] * kw;
          wt += kw;
        }
      }
      out[y * w + x] = sum / wt;
    }
  }
  return out;
}

/** Equidistância automática: cerca de 12 curvas no desnível, nunca menor que 5 m (limite do SRTM). */
export function autoInterval(min: number, max: number) {
  const range = Math.max(0, max - min);
  const steps = [5, 10, 20, 25, 50, 100, 200, 250, 500];
  return steps.find((s) => range / s <= 14) ?? 500;
}

export type Polyline = Array<[number, number]>;

/**
 * Isolinhas de um nível (marching squares) em coordenadas da grade, já unidas em polilinhas.
 * Pontos de sela são resolvidos pela média do quadrado.
 */
export function isolines(v: ArrayLike<number>, w: number, h: number, value: number): Polyline[] {
  // Altitudes inteiras caem exatamente no nível com frequência: um deslocamento mínimo evita curvas passando pelos nós da grade
  const level = value + 1e-6;
  const segs: Seg[] = [];
  // Cada ponto fica sobre uma aresta da grade: a chave da aresta une os segmentos sem depender de arredondamento
  const cut = (key: string, x1: number, y1: number, a: number, x2: number, y2: number, b: number): Pt => {
    const t = a === b ? 0.5 : (level - a) / (b - a);
    return { key, p: [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t] };
  };
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const a = v[y * w + x], b = v[y * w + x + 1], c = v[(y + 1) * w + x + 1], d = v[(y + 1) * w + x];
      const idx = (a >= level ? 8 : 0) | (b >= level ? 4 : 0) | (c >= level ? 2 : 0) | (d >= level ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      const top = () => cut(`h${x},${y}`, x, y, a, x + 1, y, b);
      const bottom = () => cut(`h${x},${y + 1}`, x, y + 1, d, x + 1, y + 1, c);
      const left = () => cut(`v${x},${y}`, x, y, a, x, y + 1, d);
      const right = () => cut(`v${x + 1},${y}`, x + 1, y, b, x + 1, y + 1, c);
      const center = (a + b + c + d) / 4 >= level;
      switch (idx) {
        case 1: case 14: segs.push([left(), bottom()]); break;
        case 2: case 13: segs.push([bottom(), right()]); break;
        case 3: case 12: segs.push([left(), right()]); break;
        case 4: case 11: segs.push([top(), right()]); break;
        case 6: case 9: segs.push([top(), bottom()]); break;
        case 7: case 8: segs.push([left(), top()]); break;
        case 5: if (center) { segs.push([left(), top()]); segs.push([bottom(), right()]); } else { segs.push([left(), bottom()]); segs.push([top(), right()]); } break;
        case 10: if (center) { segs.push([top(), right()]); segs.push([left(), bottom()]); } else { segs.push([left(), top()]); segs.push([bottom(), right()]); } break;
      }
    }
  }
  return joinSegments(segs);
}

interface Pt { key: string; p: [number, number] }
type Seg = [Pt, Pt];

/** Une segmentos com extremos na mesma aresta em polilinhas. */
export function joinSegments(segs: Seg[]): Polyline[] {
  const ends = new Map<string, number[]>();
  segs.forEach((s, i) => { for (const q of s) ends.set(q.key, [...(ends.get(q.key) ?? []), i]); });
  const used = new Uint8Array(segs.length);
  const lines: Polyline[] = [];
  segs.forEach((s, i) => {
    if (used[i]) return;
    used[i] = 1;
    const line: Pt[] = [s[0], s[1]];
    for (const atEnd of [true, false]) {
      for (;;) {
        const tip = atEnd ? line[line.length - 1] : line[0];
        const next = (ends.get(tip.key) ?? []).find((j) => !used[j]);
        if (next === undefined) break;
        used[next] = 1;
        const [p, q] = segs[next];
        const other = p.key === tip.key ? q : p;
        if (atEnd) line.push(other); else line.unshift(other);
      }
    }
    lines.push(line.map((q) => q.p));
  });
  return lines;
}

export interface Contour { level: number; index: boolean; lines: LngLat[][] }

/** Curvas de nível da grade em lng/lat; a cada 5 curvas, uma mestra (com cota). */
export function contours(grid: ElevationGrid, interval: number): Contour[] {
  const first = Math.ceil(grid.min / interval) * interval;
  const out: Contour[] = [];
  for (let level = first; level <= grid.max; level += interval) {
    const lines = isolines(grid.values, grid.width, grid.height, level).filter((l) => l.length > 2).map((l) => l.map(([x, y]) => grid.toLngLat(x, y)));
    if (lines.length) out.push({ level, index: Math.round(level / interval) % 5 === 0, lines });
  }
  return out;
}

/** Remove pontos a menos de `minMm` do anterior (no papel). */
export function simplify(points: Array<[number, number]>, minMm = 0.25) {
  if (points.length < 3) return points;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = out[out.length - 1];
    if (Math.hypot(points[i][0] - px, points[i][1] - py) >= minMm) out.push(points[i]);
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Rampa hipsométrica (verde → amarelo → marrom → branco), em fração 0..1 do desnível. */
export const HYPSO_RAMP: Array<[number, string]> = [
  [0, '#4f8f4a'], [0.25, '#a8c66c'], [0.5, '#e8d98b'], [0.75, '#c89a63'], [1, '#f2ece4'],
];

// ───────────── Caracterização do relevo por área (quadro da planta e relatório) ─────────────

/** Classes de declividade da EMBRAPA (Sistema Brasileiro de Classificação de Solos), em %. */
export const SLOPE_CLASSES = [
  { label: 'Plano', minPct: 0, maxPct: 3 },
  { label: 'Suave ondulado', minPct: 3, maxPct: 8 },
  { label: 'Ondulado', minPct: 8, maxPct: 20 },
  { label: 'Forte ondulado', minPct: 20, maxPct: 45 },
  { label: 'Montanhoso', minPct: 45, maxPct: 75 },
  { label: 'Escarpado', minPct: 75, maxPct: Infinity },
] as const;

/** Lei 12.651/2012: uso restrito entre 25° e 45° (art. 11) e APP acima de 45° (art. 4º, V). */
export const RESTRICTED_MIN_DEG = 25;
export const APP_MIN_DEG = 45;

const SECTORS = ['Norte', 'Nordeste', 'Leste', 'Sudeste', 'Sul', 'Sudoeste', 'Oeste', 'Noroeste'];

export interface AreaRelief {
  areaId: string;
  name: string;
  /** Área oficial (geodésica) do polígono; as faixas são proporcionais às células amostradas. */
  areaHa: number;
  /** Células de altitude dentro da área e tamanho médio da célula no terreno. */
  cells: number;
  cellSizeM: number;
  /** Poucas células: resultado só indicativo. */
  lowSample: boolean;
  minAlt: number;
  meanAlt: number;
  maxAlt: number;
  amplitude: number;
  slopeMeanPct: number;
  slopeMaxPct: number;
  classes: Array<{ label: string; range: string; areaHa: number; pct: number }>;
  /** Classe com maior área. */
  predominant: string;
  restrictedHa: number;
  restrictedPct: number;
  appHa: number;
  appPct: number;
  /** Orientação predominante das vertentes (sem as partes planas); null em área plana. */
  aspect: string | null;
}

export const pctToDeg = (pct: number) => (Math.atan(pct / 100) * 180) / Math.PI;
export const degToPct = (deg: number) => Math.tan((deg * Math.PI) / 180) * 100;

/** Ponto dentro do polígono (anéis em lng/lat; o 1º é o contorno, os demais são buracos): regra par-ímpar. */
export function insidePolygon(p: LngLat, rings: number[][][]) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

const classRange = (c: (typeof SLOPE_CLASSES)[number]) => (c.maxPct === Infinity ? `acima de ${c.minPct}%` : `${c.minPct} a ${c.maxPct}%`);

/**
 * Estatísticas de relevo de um polígono a partir da grade de altitudes. Declividade pelo método de Horn (vizinhança 3×3);
 * as células da borda da grade ficam de fora (a grade deve ter margem em volta da área).
 */
export function areaRelief(grid: ElevationGrid, area: { areaId: string; name: string; areaM2: number; rings: number[][][] }): AreaRelief | null {
  const { width: w, height: h, values: v } = grid;
  let n = 0, sumAlt = 0, minAlt = Infinity, maxAlt = -Infinity, sumSlope = 0, maxSlope = 0, sumCell = 0, restricted = 0, app = 0;
  const classCount = SLOPE_CLASSES.map(() => 0);
  const aspectCount = SECTORS.map(() => 0);
  const restrictedPct = degToPct(RESTRICTED_MIN_DEG);
  const appPct = degToPct(APP_MIN_DEG);
  for (let y = 1; y < h - 1; y++) {
    const cs = grid.cellSizeM(y);
    for (let x = 1; x < w - 1; x++) {
      if (!insidePolygon(grid.toLngLat(x, y), area.rings)) continue;
      const at = (dx: number, dy: number) => v[(y + dy) * w + x + dx];
      const [a, b, c, d, e, f, g, hh, i] = [at(-1, -1), at(0, -1), at(1, -1), at(-1, 0), at(0, 0), at(1, 0), at(-1, 1), at(0, 1), at(1, 1)];
      const dzdx = (c + 2 * f + i - (a + 2 * d + g)) / (8 * cs);
      const dzdy = (g + 2 * hh + i - (a + 2 * b + c)) / (8 * cs); // a grade cresce para o sul
      const slopePct = Math.hypot(dzdx, dzdy) * 100;
      n++;
      sumCell += cs;
      sumAlt += e;
      if (e < minAlt) minAlt = e;
      if (e > maxAlt) maxAlt = e;
      sumSlope += slopePct;
      if (slopePct > maxSlope) maxSlope = slopePct;
      classCount[SLOPE_CLASSES.findIndex((k) => slopePct < k.maxPct)]++;
      if (slopePct > appPct) app++;
      else if (slopePct >= restrictedPct) restricted++;
      if (slopePct >= 3) {
        // Sentido da descida: componente leste = -dz/dx; norte = +dz/dy (a grade cresce para o sul)
        const bearing = ((Math.atan2(-dzdx, dzdy) * 180) / Math.PI + 360) % 360;
        aspectCount[Math.round(bearing / 45) % 8]++;
      }
    }
  }
  if (!n) return null;
  const areaHa = area.areaM2 / 10_000;
  const share = (k: number) => k / n;
  const classes = SLOPE_CLASSES.map((k, idx) => ({ label: k.label, range: classRange(k), pct: share(classCount[idx]) * 100, areaHa: share(classCount[idx]) * areaHa }));
  const top = classes.reduce((best, k) => (k.pct > best.pct ? k : best), classes[0]);
  const aspectTotal = aspectCount.reduce((s, k) => s + k, 0);
  return {
    areaId: area.areaId, name: area.name, areaHa, cells: n, cellSizeM: sumCell / n, lowSample: n < 30,
    minAlt, meanAlt: sumAlt / n, maxAlt, amplitude: maxAlt - minAlt,
    slopeMeanPct: sumSlope / n, slopeMaxPct: maxSlope,
    classes, predominant: top.label,
    restrictedHa: share(restricted) * areaHa, restrictedPct: share(restricted) * 100,
    appHa: share(app) * areaHa, appPct: share(app) * 100,
    // Vertentes: só quando ao menos 20% da área tem inclinação (3% ou mais)
    aspect: aspectTotal >= n * 0.2 ? SECTORS[aspectCount.indexOf(Math.max(...aspectCount))] : null,
  };
}

/** Busca a grade de altitudes que cobre as áreas (com margem) e calcula o relevo de cada uma. */
export async function reliefOfAreas(
  areas: Array<{ areaId: string; name: string; areaM2: number; geometry: { coordinates: number[][][] } }>,
  fetchTile?: (z: number, x: number, y: number) => Promise<ImageData>,
): Promise<AreaRelief[]> {
  if (!areas.length) return [];
  const pts = areas.flatMap((a) => a.geometry.coordinates[0]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [w, s, e, n] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const mx = Math.max((e - w) * 0.1, 0.003);
  const my = Math.max((n - s) * 0.1, 0.003);
  const grid = await fetchElevationGrid([w - mx, s - my, e + mx, n + my], fetchTile);
  return areas
    .map((a) => areaRelief(grid, { areaId: a.areaId, name: a.name, areaM2: a.areaM2, rings: a.geometry.coordinates }))
    .filter((r): r is AreaRelief => !!r);
}
