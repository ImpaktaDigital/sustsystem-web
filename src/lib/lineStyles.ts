import type { LineStyle } from '../api/types';

/**
 * Traços das linhas: o mesmo padrão no mapa (MapLibre `line-dasharray`, em múltiplos da espessura), na interface (SVG)
 * e na planta (PDF, em pontos).
 */
export const LINE_STYLE_LABELS: Record<LineStyle, string> = {
  SOLID: 'Contínua',
  DASHED: 'Tracejada',
  DOTTED: 'Pontilhada',
  DASH_DOT: 'Traço e ponto',
};

/** Padrão em múltiplos da espessura (vazio = contínua). */
export function dashPattern(style: LineStyle): number[] {
  switch (style) {
    case 'DASHED': return [4, 2.5];
    case 'DOTTED': return [1, 2];
    case 'DASH_DOT': return [5, 2, 1, 2];
    default: return [];
  }
}

/** Amostra da linha (legenda, listas, seletores). */
export function lineSampleSvg(color: string, style: LineStyle, width: number, length = 28) {
  const w = Math.max(1.5, Math.min(width, 5));
  const dash = dashPattern(style).map((d) => d * w).join(' ');
  const h = 12;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${length}" height="${h}" viewBox="0 0 ${length} ${h}">`
    + `<line x1="1" y1="${h / 2}" x2="${length - 1}" y2="${h / 2}" stroke="${color}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''} stroke-linecap="butt"/>`
    + '</svg>';
}
