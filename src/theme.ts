import { createTheme, type CSSVariablesResolver, type MantineColorsTuple } from '@mantine/core';
import { DEFAULT_PRIMARY, DEFAULT_SECONDARY, shadesOf, tonesOf } from './brand/palette';

/** Identidade do SustSystem (seção 11.5): verde escuro, verde natural, branco, cinza e azul discreto. */
const forest: MantineColorsTuple = [
  '#ecf7f1', '#d6ece0', '#a9d8bf', '#79c39c', '#52b17f', '#3a9a68', '#2b7f55', '#1d5c3f', '#154a32', '#0b3423',
];
const slateBlue: MantineColorsTuple = [
  '#eef3f9', '#dbe4ef', '#b3c7df', '#88a8ce', '#658ebf', '#4f7db6', '#4374b3', '#34629d', '#2b578d', '#1e4b7e',
];

/**
 * Tema com as cores da organização.
 * - `brand` (primária) e `accent` (secundária) mudam conforme a organização;
 * - `forest` e `slateBlue` são fixas e têm significado (ativo/validado/sucesso e informação): não seguem a marca,
 *   para que uma marca vermelha, por exemplo, não faça "Ativo" parecer erro.
 */
export function buildTheme(primary: string | null, secondary: string | null) {
  const tones = { brand: tonesOf(primary ?? DEFAULT_PRIMARY), accent: tonesOf(secondary ?? DEFAULT_SECONDARY) };
  const tuple = (hex: string | null, fallback: MantineColorsTuple) => (hex ? (shadesOf(hex) as unknown as MantineColorsTuple) : fallback);
  // Tons claros (≈ 50% para o branco) para texto sobre fundo escuro
  const darkText = { brand: shadesOf(primary ?? DEFAULT_PRIMARY)[3], accent: shadesOf(secondary ?? DEFAULT_SECONDARY)[3] };
  // Só com marca clara: evita mudar a cor do texto dos demais botões (laranja, amarelo) no tema padrão
  const lightBrand = tones.brand.on !== '#ffffff' || tones.accent.on !== '#ffffff';

  const theme = createTheme({
    primaryColor: 'brand',
    primaryShade: { light: 7, dark: 5 },
    colors: { brand: tuple(primary, forest), accent: tuple(secondary, slateBlue), forest, slateBlue },
    autoContrast: lightBrand,
    luminanceThreshold: 0.3,
    fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    headings: { fontWeight: '650' },
    defaultRadius: 'md',
    components: {
      TextInput: { defaultProps: { radius: 'md' } },
      Button: { defaultProps: { radius: 'md' } },
      // Listas zebradas em todo o sistema (linhas alternadas facilitam acompanhar a leitura)
      Table: { defaultProps: { striped: true, highlightOnHover: true } },
    },
  });

  const resolver: CSSVariablesResolver = () => ({
    variables: {
      '--brand-solid': tones.brand.solid,
      '--brand-plate': tones.brand.plate,
      '--brand-on': tones.brand.on,
      '--brand-text': tones.brand.text,
      '--brand-soft': tones.brand.soft,
      '--brand-hover': tones.brand.hover,
      '--accent-solid': tones.accent.solid,
      '--accent-soft': tones.accent.soft,
    },
    light: {
      // Textos, links, ícones e contornos usam a versão legível da cor; preenchimentos usam a cor exata da marca
      ...Object.fromEntries(Object.entries(tones).flatMap(([name, t]) => [
        [`--mantine-color-${name}-text`, t.text],
        [`--mantine-color-${name}-light`, t.soft],
        [`--mantine-color-${name}-light-hover`, `color-mix(in srgb, ${t.soft}, ${t.solid} 12%)`],
        [`--mantine-color-${name}-light-color`, t.text],
        [`--mantine-color-${name}-outline`, t.text],
        [`--mantine-color-${name}-filled-hover`, t.hover],
      ])),
      '--mantine-color-anchor': tones.brand.text,
    },
    // Modo escuro: textos/links da marca numa versão clara (o tom escuro some sobre o fundo escuro); fundos suaves escurecidos
    dark: {
      ...Object.fromEntries(Object.entries(darkText).flatMap(([name, light]) => [
        [`--mantine-color-${name}-text`, light],
        [`--mantine-color-${name}-light-color`, light],
        [`--mantine-color-${name}-outline`, light],
      ])),
      '--mantine-color-anchor': darkText.brand,
      '--brand-text': darkText.brand,
      '--brand-soft': `color-mix(in srgb, ${tones.brand.solid} 22%, var(--mantine-color-dark-7))`,
      '--accent-soft': `color-mix(in srgb, ${tones.accent.solid} 22%, var(--mantine-color-dark-7))`,
    },
  });

  return { theme, resolver, tones };
}
