import type { TemperatureGrid } from '../api/types';
import { formatTemperature, TEMPERATURE_BANDS, temperatureBand } from '../lib/temperature';
import type { MapOverlay } from './MapView';

/** Preenche pontos sem dado com a média dos vizinhos que têm (repetindo até não sobrar buraco). */
export function fillGaps(values: Array<number | null>, cols: number, rows: number): number[] | null {
  const v = values.slice();
  if (!v.some((x) => x != null)) return null;
  for (let pass = 0; pass < cols + rows && v.some((x) => x == null); pass++) {
    const next = v.slice();
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (v[r * cols + c] != null) continue;
        const n = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]]
          .filter(([y, x]) => y >= 0 && y < rows && x >= 0 && x < cols)
          .map(([y, x]) => v[y * cols + x])
          .filter((x): x is number => x != null);
        if (n.length) next[r * cols + c] = n.reduce((a, b) => a + b, 0) / n.length;
      }
    }
    v.splice(0, v.length, ...next);
  }
  return v as number[];
}

/** Interpolação bilinear na grade (linhas do norte para o sul). */
export function sampleGrid(g: Pick<TemperatureGrid, 'west' | 'north' | 'step' | 'cols' | 'rows'>, values: number[], lng: number, lat: number) {
  const x = Math.min(Math.max((lng - g.west) / g.step, 0), g.cols - 1);
  const y = Math.min(Math.max((g.north - lat) / g.step, 0), g.rows - 1);
  const c0 = Math.floor(x), r0 = Math.floor(y);
  const c1 = Math.min(c0 + 1, g.cols - 1), r1 = Math.min(r0 + 1, g.rows - 1);
  const fx = x - c0, fy = y - r0;
  const at = (r: number, c: number) => values[r * g.cols + c];
  const top = at(r0, c0) * (1 - fx) + at(r0, c1) * fx;
  const bottom = at(r1, c0) * (1 - fx) + at(r1, c1) * fx;
  return top * (1 - fy) + bottom * fy;
}

const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const invMercY = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;
const hexRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const BAND_RGB = TEMPERATURE_BANDS.map((b) => hexRgb(b.bg));
const bandIndex = (t: number) => TEMPERATURE_BANDS.indexOf(temperatureBand(t));

/**
 * Camada meteorológica: cada pixel recebe a cor da faixa de 4 °C da temperatura interpolada (manchas como num mapa
 * do tempo) e as divisas entre faixas ganham uma linha mais forte (isotermas). Rótulos com o valor nos pontos da grade.
 */
export function renderTemperatureField(grid: TemperatureGrid, width = 640): MapOverlay | null {
  const values = fillGaps(grid.values, grid.cols, grid.rows);
  if (!values) return null;
  // Altura proporcional na projeção do mapa (Web Mercator), para os pixels ficarem quadrados na tela
  const yN = mercY(grid.north), yS = mercY(grid.south);
  const spanX = ((grid.east - grid.west) * Math.PI) / 180;
  const height = Math.max(16, Math.min(1024, Math.round((width * (yN - yS)) / spanX)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(width, height);
  const bands = new Int8Array(width * height);
  for (let py = 0; py < height; py++) {
    const lat = invMercY(yN - ((py + 0.5) / height) * (yN - yS));
    for (let px = 0; px < width; px++) {
      const lng = grid.west + ((px + 0.5) / width) * (grid.east - grid.west);
      bands[py * width + px] = bandIndex(sampleGrid(grid, values, lng, lat));
    }
  }
  for (let i = 0; i < bands.length; i++) {
    const px = i % width;
    const edge = (px + 1 < width && bands[i + 1] !== bands[i]) || (i + width < bands.length && bands[i + width] !== bands[i]);
    const [r, g, b] = BAND_RGB[bands[i]];
    const k = edge ? 0.7 : 1; // isoterma: mesma cor, mais escura e opaca
    img.data.set([r * k, g * k, b * k, edge ? 255 : 205], i * 4);
  }
  ctx.putImageData(img, 0, 0);

  // Rótulos em todos os pontos da grade (no máximo 64, espaçados pelo passo da grade)
  const every = 1;
  const labels: NonNullable<MapOverlay['labels']> = [];
  for (let r = 0; r < grid.rows; r += every) {
    for (let c = 0; c < grid.cols; c += every) {
      const t = grid.values[r * grid.cols + c];
      if (t != null) labels.push({ longitude: grid.west + c * grid.step, latitude: grid.north - r * grid.step, text: formatTemperature(t) });
    }
  }
  return {
    url: canvas.toDataURL('image/png'),
    coordinates: [[grid.west, grid.north], [grid.east, grid.north], [grid.east, grid.south], [grid.west, grid.south]],
    opacity: 0.65,
    labels,
  };
}
