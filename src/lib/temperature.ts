/**
 * Escala divergente de temperatura (°C), faixas de 4 °C: azul = frio, cinza neutro = ameno (21–25 °C), vermelho = quente,
 * até 41–45 °C (máximas do semiárido).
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
  { below: 9, label: 'abaixo de 9°', bg: '#0e3d7e', fg: '#ffffff' },
  { below: 13, label: '9–13°', bg: '#1b64be', fg: '#ffffff' },
  { below: 17, label: '13–17°', bg: '#519ced', fg: '#191919' },
  { below: 21, label: '17–21°', bg: '#9dc8f7', fg: '#191919' },
  { below: 25, label: '21–25°', bg: '#efefef', fg: '#191919' },
  { below: 29, label: '25–29°', bg: '#f8b4b4', fg: '#191919' },
  { below: 33, label: '29–33°', bg: '#ec5f60', fg: '#191919' },
  { below: 37, label: '33–37°', bg: '#cc2a2b', fg: '#ffffff' },
  { below: 41, label: '37–41°', bg: '#951b1c', fg: '#ffffff' },
  { below: Infinity, label: '41–45° ou mais', bg: '#5e0e0f', fg: '#ffffff' },
];

export function temperatureBand(celsius: number): TemperatureBand {
  return TEMPERATURE_BANDS.find((b) => celsius < b.below) ?? TEMPERATURE_BANDS[TEMPERATURE_BANDS.length - 1];
}

/** 27,4 → "27,4 °C"; compacto (etiqueta do mapa) → "27,4°". Sempre 1 casa, para o número bater com a faixa de cor. */
export function formatTemperature(celsius: number, full = false) {
  const n = celsius.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return full ? `${n} °C` : `${n}°`;
}
