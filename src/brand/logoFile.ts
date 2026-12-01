import { luminance } from './palette';

const MAX_W = 800;
const MAX_H = 400;
const MAX_BYTES = 512 * 1024;
const MAX_INPUT_BYTES = 10 * 1024 * 1024;
export const LOGO_ACCEPT = 'image/png,image/jpeg,image/webp,image/svg+xml';

export interface PreparedLogo {
  /** data:image/png;base64,… */
  dataUrl: string;
  /** A logo é clara e sumiria no fundo branco: sugere exibi-la sobre a cor primária. */
  isLight: boolean;
}

async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('Não foi possível ler a imagem. Use um arquivo PNG, JPG, WebP ou SVG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Área ocupada pela logo, sem as margens transparentes (ou brancas, em imagem sem transparência). */
function contentBox(data: Uint8ClampedArray, w: number, h: number) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  let hasAlpha = false;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) { hasAlpha = true; break; }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const visible = hasAlpha ? data[i + 3] > 8 : data[i] < 248 || data[i + 1] < 248 || data[i + 2] < 248;
      if (!visible) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const hexOf = (r: number, g: number, b: number) => `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;

/** Prepara a logo no navegador: recorta margens, reduz e converte para PNG (um SVG vira imagem, sem scripts). */
export async function prepareLogo(file: File): Promise<PreparedLogo> {
  if (file.size > MAX_INPUT_BYTES) throw new Error('A imagem deve ter no máximo 10 MB.');
  const img = await loadImage(file);
  // SVG sem dimensões pode vir com tamanho zero
  const iw = img.naturalWidth || 800;
  const ih = img.naturalHeight || 400;
  const vector = file.type === 'image/svg+xml';
  const k = Math.min(1600 / iw, 1600 / ih, vector ? 8 : 1);
  const src = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(iw * k)), height: Math.max(1, Math.round(ih * k)) });
  const sctx = src.getContext('2d', { willReadFrequently: true })!;
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(img, 0, 0, src.width, src.height);
  const box = contentBox(sctx.getImageData(0, 0, src.width, src.height).data, src.width, src.height);
  if (!box) throw new Error('A imagem está vazia.');

  let scale = Math.min(MAX_W / box.w, MAX_H / box.h, 1);
  for (let attempt = 0; attempt < 8; attempt++) {
    const out = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(box.w * scale)), height: Math.max(1, Math.round(box.h * scale)) });
    const ctx = out.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height);
    const dataUrl = out.toDataURL('image/png');
    if ((dataUrl.length - dataUrl.indexOf(',')) * 0.75 <= MAX_BYTES) {
      const { data } = ctx.getImageData(0, 0, out.width, out.height);
      let light = 0;
      let total = 0;
      let opaque = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] >= 250) opaque++;
        if (data[i + 3] < 128) continue;
        total++;
        if (luminance(hexOf(data[i], data[i + 1], data[i + 2])) > 0.75) light++;
      }
      // Imagem opaca (com fundo próprio) não precisa de outro fundo
      const isLight = total > 0 && light / total > 0.8 && opaque / (data.length / 4) < 0.98;
      return { dataUrl, isLight };
    }
    scale *= 0.8;
  }
  throw new Error('A imagem é complexa demais. Use uma versão menor da logo.');
}
