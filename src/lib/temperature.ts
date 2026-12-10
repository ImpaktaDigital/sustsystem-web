/**
 * Escala divergente de temperatura (°C): azul = frio, cinza neutro = ameno (21–25 °C), vermelho = quente.
 * O número fica sempre escrito na etiqueta — a cor só reforça, nunca é a única informação.
 */
export interface TemperatureBand {
  /** Limite superior (exclusivo) da faixa; a última vai até +∞. */
  below: number;
  label: string;
  bg: string;
  fg: string;
}

export const TEMPERATURE_BANDS: TemperatureBand[] = [
  { below: 12, label: 'abaixo de 12°', bg: '#0e3d7e', fg: '#ffffff' },
  { below: 17, label: '12–17°', bg: '#338ced', fg: '#ffffff' },
  { below: 21, label: '17–21°', bg: '#9dc8f7', fg: '#191919' },
  { below: 25, label: '21–25°', bg: '#efefef', fg: '#191919' },
  { below: 29, label: '25–29°', bg: '#f5a3a3', fg: '#191919' },
  { below: 33, label: '29–33°', bg: '#ec4647', fg: '#ffffff' },
  { below: Infinity, label: '33° ou mais', bg: '#8f1d1e', fg: '#ffffff' },
];

export function temperatureBand(celsius: number): TemperatureBand {
  return TEMPERATURE_BANDS.find((b) => celsius < b.below) ?? TEMPERATURE_BANDS[TEMPERATURE_BANDS.length - 1];
}

/** 27,4 → "27,4 °C"; compacto (etiqueta do mapa) → "27,4°". Sempre 1 casa, para o número bater com a faixa de cor. */
export function formatTemperature(celsius: number, full = false) {
  const n = celsius.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return full ? `${n} °C` : `${n}°`;
}
