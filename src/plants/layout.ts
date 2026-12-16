import type { LngLat } from '../lib/geodesy';

/**
 * Geometria da folha e da escala da planta.
 * - Folhas ABNT série A, sempre em paisagem; margens da NBR 10068 (esquerda 25 mm; demais 10 mm em A0/A1 e 7 mm em A2–A4).
 * - O mapa é desenhado em Web Mercator (o mesmo do mapa de fundo) com a escala exata no centro da folha;
 *   na extensão de uma planta a variação de escala é desprezível.
 */
export type SheetSize = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
export const SHEET_SIZES: SheetSize[] = ['A4', 'A3', 'A2', 'A1', 'A0'];

/** Dimensões em mm (paisagem). */
export const SHEET_MM: Record<SheetSize, [number, number]> = {
  A4: [297, 210],
  A3: [420, 297],
  A2: [594, 420],
  A1: [841, 594],
  A0: [1189, 841],
};

/** Largura da coluna lateral (legenda, quadros, carimbo). */
export const SIDEBAR_MM: Record<SheetSize, number> = { A4: 82, A3: 105, A2: 135, A1: 170, A0: 185 };

/**
 * Escalas de uso corrente em plantas topográficas e ambientais (múltiplos de 1, 1,25, 1,5, 2, 2,5, 3, 4, 5, 6 e 7,5 × 10ⁿ, com
 * as escalas recomendadas pela NBR 8196 entre elas). Passos curtos entre uma e outra permitem enquadrar a área sem sobra.
 */
export const STANDARD_SCALES = [
  100, 200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 7500, 10000, 12500, 15000, 20000, 25000,
  30000, 40000, 50000, 60000, 75000, 100000, 125000, 150000, 200000, 250000, 300000, 400000, 500000, 750000, 1000000, 1500000, 2000000,
];

export interface Frame {
  sheet: SheetSize;
  width: number;
  height: number;
  /** Área útil (dentro das margens). */
  inner: { x: number; y: number; w: number; h: number };
  /** Moldura do mapa. */
  map: { x: number; y: number; w: number; h: number };
  /** Coluna lateral. */
  side: { x: number; y: number; w: number; h: number };
}

export function frameOf(sheet: SheetSize): Frame {
  const [width, height] = SHEET_MM[sheet];
  const m = sheet === 'A0' || sheet === 'A1' ? 10 : 7;
  const inner = { x: 25, y: m, w: width - 25 - m, h: height - 2 * m };
  const sw = SIDEBAR_MM[sheet];
  return {
    sheet,
    width,
    height,
    inner,
    map: { x: inner.x, y: inner.y, w: inner.w - sw, h: inner.h },
    side: { x: inner.x + inner.w - sw, y: inner.y, w: sw, h: inner.h },
  };
}

// ───────────── Web Mercator em milímetros de papel ─────────────

const R = 6378137;
const lngX = (lng: number, ws: number) => ((180 + lng) / 360) * ws;
const latY = (lat: number, ws: number) => ((180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))) * ws) / 360;

/** Projeção para a moldura do mapa: [lng, lat] → [x, y] em mm de papel (origem no canto superior esquerdo da folha). */
export function paperProjection(center: LngLat, scaleDenominator: number, map: Frame['map']) {
  // Tamanho do "mundo" em mm de papel para que a escala seja exata no centro
  const ws = (2 * Math.PI * R * Math.cos((center[1] * Math.PI) / 180) * 1000) / scaleDenominator;
  const cx = lngX(center[0], ws);
  const cy = latY(center[1], ws);
  const ox = map.x + map.w / 2;
  const oy = map.y + map.h / 2;
  const project = ([lng, lat]: LngLat): [number, number] => [lngX(lng, ws) - cx + ox, latY(lat, ws) - cy + oy];
  const unproject = ([x, y]: [number, number]): LngLat => {
    const wx = x - ox + cx;
    const wy = y - oy + cy;
    const lng = (wx / ws) * 360 - 180;
    const lat = (360 / Math.PI) * Math.atan(Math.exp(((180 - (wy * 360) / ws) * Math.PI) / 180)) - 90;
    return [lng, lat];
  };
  /** Zoom MapLibre (tiles de 512 px) para renderizar o fundo com `dpi` pontos por polegada. */
  const zoomForDpi = (dpi: number) => Math.log2((ws * dpi) / 25.4 / 512);
  return { project, unproject, zoomForDpi };
}

// ───────────── Escolha automática ─────────────

function extentMeters(points: LngLat[]) {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) { w = Math.min(w, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y); }
  const lat = (s + n) / 2;
  return {
    center: [(w + e) / 2, (s + n) / 2] as LngLat,
    widthM: (e - w) * 111_320 * Math.cos((lat * Math.PI) / 180),
    heightM: (n - s) * 110_574,
  };
}

/** Limite do fundo automático: projetos com maior dimensão até este valor usam o mapa; acima, satélite. */
export const SATELLITE_MIN_EXTENT_M = 1000;

/** Maior dimensão (m) da extensão dos pontos do projeto. */
export function maxExtentMeters(points: LngLat[]) {
  if (!points.length) return 0;
  const { widthM, heightM } = extentMeters(points);
  return Math.max(widthM, heightM);
}

/** Fundo automático: até 999 m de extensão → mapa; a partir de 1 km → satélite. */
export function autoBasemap(points: LngLat[]): 'satellite' | 'streets' {
  return maxExtentMeters(points) < SATELLITE_MIN_EXTENT_M ? 'streets' : 'satellite';
}

/** Menor escala padrão em que a extensão (com folga) cabe na moldura do mapa. */
export function fittingScale(sheet: SheetSize, widthM: number, heightM: number, padding = 1.15) {
  const { map } = frameOf(sheet);
  const needed = Math.max((widthM * padding * 1000) / map.w, (heightM * padding * 1000) / map.h);
  return STANDARD_SCALES.find((s) => s >= needed) ?? STANDARD_SCALES[STANDARD_SCALES.length - 1];
}

/**
 * Folha e escala automáticas conforme a dimensão do projeto:
 * - delimitação: a folha cresce com a maior dimensão da área (até 250 m → A4; 600 m → A3; 1,5 km → A2; 4 km → A1; acima → A0);
 * - localização: mostra o entorno (5× a extensão, no mínimo 2 km), em A4 ou A3;
 * - percurso: todo o trajeto, da partida ao empreendimento, com folga; A4 até 6 km de extensão, A3 acima.
 */
export function autoLayout(kind: 'LOCATION' | 'DELIMITATION' | 'ROUTE', points: LngLat[]) {
  if (!points.length) return null;
  const ext = extentMeters(points);
  let { widthM, heightM } = ext;
  let sheet: SheetSize;
  if (kind === 'ROUTE') {
    widthM = Math.max(widthM, 400);
    heightM = Math.max(heightM, 300);
    sheet = Math.max(widthM, heightM) > 6000 ? 'A3' : 'A4';
    return { sheet, scaleDenominator: fittingScale(sheet, widthM, heightM, ROUTE_PADDING), center: ext.center, widthM, heightM };
  }
  if (kind === 'LOCATION') {
    widthM = Math.max(widthM * 5, 2000);
    heightM = Math.max(heightM * 5, 2000 * 0.66);
    sheet = Math.max(widthM, heightM) > 8000 ? 'A3' : 'A4';
  } else {
    const d = Math.max(widthM, heightM, 1);
    sheet = d <= 250 ? 'A4' : d <= 600 ? 'A3' : d <= 1500 ? 'A2' : d <= 4000 ? 'A1' : 'A0';
  }
  return { sheet, scaleDenominator: fittingScale(sheet, widthM, heightM), center: ext.center, widthM, heightM };
}

/** "Bom" intervalo (1, 2, 2,5 ou 5 × 10ⁿ) próximo do valor. */
export function niceInterval(value: number) {
  const exp = Math.floor(Math.log10(value));
  const base = 10 ** exp;
  const f = value / base;
  return (f < 1.5 ? 1 : f < 2.25 ? 2 : f < 3.5 ? 2.5 : f < 7.5 ? 5 : 10) * base;
}

// ───────────── Enquadramento (prévia da folha no mapa) ─────────────

/** Cantos geográficos da moldura do mapa (sentido horário, a partir do canto superior esquerdo). */
export function frameCorners(sheet: SheetSize, scaleDenominator: number, center: LngLat): LngLat[] {
  const { map } = frameOf(sheet);
  const proj = paperProjection(center, scaleDenominator, map);
  return [[map.x, map.y], [map.x + map.w, map.y], [map.x + map.w, map.y + map.h], [map.x, map.y + map.h]].map((p) => proj.unproject(p as [number, number]));
}

/**
 * Quanto o projeto ocupa da moldura do mapa: largura e altura do retângulo envolvente em % da moldura e se ele cabe inteiro
 * (com 3% de respiro nas bordas). Serve para o indicador de enquadramento do gerador.
 */
export function frameFit(sheet: SheetSize, scaleDenominator: number, center: LngLat, points: LngLat[]) {
  const { map } = frameOf(sheet);
  if (!points.length) return { widthPct: 0, heightPct: 0, fits: true };
  const proj = paperProjection(center, scaleDenominator, map);
  const xy = points.map((p) => proj.project(p));
  const xs = xy.map((p) => p[0]);
  const ys = xy.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const mx = map.w * 0.03;
  const my = map.h * 0.03;
  return {
    widthPct: ((x1 - x0) / map.w) * 100,
    heightPct: ((y1 - y0) / map.h) * 100,
    fits: x0 >= map.x + mx && x1 <= map.x + map.w - mx && y0 >= map.y + my && y1 <= map.y + map.h - my,
  };
}

/** Folga do enquadramento do percurso (A, B e a escala gráfica longe das bordas). */
export const ROUTE_PADDING = 1.25;

/** Escala vizinha na lista padrão: `dir` = +1 (menor escala, mostra mais terreno) ou -1 (maior escala, mais detalhe). */
export function stepScale(current: number, dir: 1 | -1) {
  const i = STANDARD_SCALES.findIndex((s) => s >= current);
  if (i < 0) return STANDARD_SCALES[STANDARD_SCALES.length - 1];
  if (dir === 1) return STANDARD_SCALES[Math.min(STANDARD_SCALES.length - 1, STANDARD_SCALES[i] === current ? i + 1 : i)];
  return STANDARD_SCALES[Math.max(0, i - 1)];
}

/** Escala padrão mais próxima (em proporção) de um valor livre — usada ao redimensionar a moldura pelo canto. */
export function snapScale(value: number) {
  return STANDARD_SCALES.reduce((best, s) => (Math.abs(Math.log(s / value)) < Math.abs(Math.log(best / value)) ? s : best), STANDARD_SCALES[0]);
}
