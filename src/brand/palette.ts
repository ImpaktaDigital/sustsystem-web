/**
 * Cores da identidade visual da organização. A pessoa escolhe qualquer cor; daqui saem os tons usados na interface,
 * sempre com contraste suficiente para leitura. Cópia idêntica em sustsystem-app/src/lib/palette.ts e sustsystem-api/src/lib/palette.ts.
 */
export const DEFAULT_PRIMARY = '#1d5c3f';
export const DEFAULT_SECONDARY = '#34629d';
const WHITE = '#ffffff';
const BLACK = '#000000';

export interface BrandTones {
  /** Cor de preenchimento (botões, faixas): a escolhida, escurecida só se quase sumir no branco. */
  solid: string;
  hover: string;
  /** Texto e ícones sobre `solid`. */
  on: string;
  /** A cor em textos, links e ícones sobre branco (contraste mínimo 4,5:1). */
  text: string;
  /** Fundo suave. */
  soft: string;
  /** Versão bem escura, para fundos escuros. */
  deep: string;
  /** Fundo para logos claras: a própria cor, ou a versão escura quando ela é clara demais. */
  plate: string;
  /** A cor escolhida precisou ser escurecida para aparecer sobre o branco. */
  adjusted: boolean;
}

export const isHex = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Mistura `amount` (0–1) de `other` em `hex`. */
export function mix(hex: string, other: string, amount: number) {
  const b = channels(other);
  return `#${channels(hex).map((c, i) => Math.round(c + (b[i] - c) * amount).toString(16).padStart(2, '0')).join('')}`;
}

export function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Escurece a cor só o necessário para atingir o contraste pedido com o fundo claro. */
export function ensureContrast(hex: string, ratio: number, background = WHITE) {
  let out = hex;
  for (let i = 1; i <= 50 && contrast(out, background) < ratio; i++) out = mix(hex, BLACK, i * 0.02);
  return out;
}

/** Branco ou preto, o que for legível sobre a cor (branco tem preferência a partir de 3:1). */
export const readableOn = (hex: string) => (contrast(hex, WHITE) >= 3 ? WHITE : BLACK);

export function tonesOf(hex: string): BrandTones {
  const base = hex.toLowerCase();
  const solid = ensureContrast(base, 1.25);
  const soft = mix(solid, WHITE, 0.9);
  const deep = mix(ensureContrast(solid, 7), BLACK, 0.35);
  return {
    solid,
    hover: mix(solid, BLACK, 0.12),
    on: readableOn(solid),
    text: ensureContrast(solid, 4.5, soft),
    soft,
    deep,
    plate: readableOn(solid) === WHITE ? solid : deep,
    adjusted: solid !== base,
  };
}

/** Dez tons (0 = mais claro). O 7 é a cor de preenchimento e o 8, a de texto. */
export function shadesOf(hex: string): string[] {
  const t = tonesOf(hex);
  return [...[0.92, 0.84, 0.68, 0.5, 0.34, 0.2, 0.09].map((w) => mix(t.solid, WHITE, w)), t.solid, t.text, t.deep];
}
