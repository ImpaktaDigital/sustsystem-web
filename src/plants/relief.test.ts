import { describe, expect, it } from 'vitest';
import { areaRelief, autoInterval, contours, decodeTerrarium, degToPct, elevationZoom, fetchElevationGrid, insidePolygon, isolines, joinSegments, pctToDeg, simplify, type ElevationGrid } from './relief';

describe('relevo', () => {
  it('decodifica terrarium', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(128, 100, 128)).toBeCloseTo(100.5, 9);
    expect(decodeTerrarium(127, 246, 0)).toBe(-10);
  });

  it('equidistância automática respeita o SRTM', () => {
    expect(autoInterval(100, 110)).toBe(5);
    expect(autoInterval(100, 300)).toBe(20);
    expect(autoInterval(0, 1200)).toBe(100);
  });

  it('zoom dos tiles conforme a extensão', () => {
    expect(elevationZoom([-38.51, -12.91, -38.5, -12.9])).toBe(13);
    expect(elevationZoom([-40, -14, -38, -12])).toBe(9);
    expect(elevationZoom([-45, -18, -38, -10])).toBe(8);
  });

  it('isolinha de um cone é um anel fechado no raio certo', () => {
    const w = 41, h = 41;
    const v = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = 100 - Math.hypot(x - 20, y - 20);
    const lines = isolines(v, w, h, 90);
    expect(lines).toHaveLength(1);
    const ring = lines[0];
    expect(ring[0][0]).toBeCloseTo(ring[ring.length - 1][0], 6);
    for (const [x, y] of ring) expect(Math.hypot(x - 20, y - 20)).toBeCloseTo(10, 0);
  });

  it('rampa gera curvas paralelas abertas nas bordas', () => {
    const w = 20, h = 10;
    const v = Float32Array.from({ length: w * h }, (_, i) => (i % w) * 2); // sobe 2 m por coluna
    const lines = isolines(v, w, h, 11);
    expect(lines).toHaveLength(1);
    expect(lines[0].every(([x]) => Math.abs(x - 5.5) < 1e-5)).toBe(true);
    expect(lines[0]).toHaveLength(h);
  });

  it('une segmentos em polilinha', () => {
    const pt = (x: number): { key: string; p: [number, number] } => ({ key: String(x), p: [x, 0] });
    const l = joinSegments([[pt(1), pt(2)], [pt(0), pt(1)], [pt(2), pt(3)]]);
    expect(l).toEqual([[[0, 0], [1, 0], [2, 0], [3, 0]]]);
  });

  it('simplifica pontos muito próximos', () => {
    expect(simplify([[0, 0], [0.1, 0], [0.2, 0], [1, 0], [1.05, 0]], 0.25)).toEqual([[0, 0], [1, 0], [1.05, 0]]);
  });

  it('grade a partir dos tiles e curvas mestras a cada 5', async () => {
    // Tile sintético: altitude = 100 + coluna/4 (m)
    const tile = (): Promise<ImageData> => {
      const data = new Uint8ClampedArray(256 * 256 * 4);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const e = 100 + x / 4 + 32768;
        const i = (y * 256 + x) * 4;
        data[i] = Math.floor(e / 256); data[i + 1] = Math.floor(e) % 256; data[i + 2] = Math.round((e % 1) * 256); data[i + 3] = 255;
      }
      return Promise.resolve({ data, width: 256, height: 256 } as ImageData);
    };
    const grid = await fetchElevationGrid([-38.52, -12.92, -38.5, -12.9], tile);
    expect(grid.zoom).toBe(13);
    expect(grid.max - grid.min).toBeGreaterThan(10);
    const cs = contours(grid, 5);
    expect(cs.length).toBeGreaterThan(1);
    expect(cs.filter((c) => c.index).every((c) => c.level % 25 === 0)).toBe(true);
    const [lng, lat] = cs[0].lines[0][0];
    expect(lng).toBeGreaterThan(-38.53); expect(lng).toBeLessThan(-38.49);
    expect(lat).toBeGreaterThan(-12.93); expect(lat).toBeLessThan(-12.89);
    // célula de ~19 m em z13 perto do equador (encolhe com o cosseno da latitude)
    expect(grid.cellSizeM(0)).toBeGreaterThan(18); expect(grid.cellSizeM(0)).toBeLessThan(19.2);
  });
});

describe('caracterização do relevo por área', () => {
  /** Plano sintético em grade de 10 m: altitude = f(coluna, linha). Coordenadas da grade = "lng/lat". */
  const plane = (f: (x: number, y: number) => number, size = 30): ElevationGrid => {
    const values = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) values[y * size + x] = f(x, y);
    return { width: size, height: size, values, min: 0, max: 0, zoom: 13, toLngLat: (gx, gy) => [gx, gy], cellSizeM: () => 10 };
  };
  const square = { areaId: 'a', name: 'Gleba', areaM2: 40_000, rings: [[[5, 5], [25, 5], [25, 25], [5, 25], [5, 5]]] };

  it('rampa de 10% a leste: ondulado, vertente para oeste', () => {
    const r = areaRelief(plane((x) => 100 + x), square)!; // sobe 1 m a cada 10 m
    expect(r.slopeMeanPct).toBeCloseTo(10, 6);
    expect(r.predominant).toBe('Ondulado');
    expect(r.classes.find((c) => c.label === 'Ondulado')!.pct).toBeCloseTo(100, 6);
    expect(r.aspect).toBe('Oeste');
    expect(r.minAlt).toBeGreaterThanOrEqual(105);
    expect(r.maxAlt).toBeLessThanOrEqual(125);
    expect(r.appHa).toBe(0);
    expect(r.areaHa).toBe(4);
  });

  it('encosta acima de 45° é APP; entre 25° e 45°, uso restrito', () => {
    const app = areaRelief(plane((_x, y) => 500 + y * 12), square)!; // 120% ≈ 50°, sobe para o sul
    expect(pctToDeg(app.slopeMeanPct)).toBeCloseTo(50.19, 1);
    expect(app.appPct).toBeCloseTo(100, 6);
    expect(app.appHa).toBeCloseTo(4, 6);
    expect(app.predominant).toBe('Escarpado');
    expect(app.aspect).toBe('Norte');
    const restricted = areaRelief(plane((x) => x * 6), square)!; // 60% ≈ 31°
    expect(restricted.restrictedPct).toBeCloseTo(100, 6);
    expect(restricted.appPct).toBe(0);
    expect(degToPct(45)).toBeCloseTo(100, 6);
  });

  it('área plana não tem vertente predominante; ponto no polígono respeita buracos', () => {
    expect(areaRelief(plane(() => 80), square)!.aspect).toBeNull();
    const withHole = [[[0, 0], [10, 0], [10, 10], [0, 10]], [[4, 4], [6, 4], [6, 6], [4, 6]]];
    expect(insidePolygon([2, 2], withHole)).toBe(true);
    expect(insidePolygon([5, 5], withHole)).toBe(false);
    expect(insidePolygon([12, 5], withHole)).toBe(false);
  });
});
