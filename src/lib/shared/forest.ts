/**
 * Inventário florestal (Fase 8D): rótulos, presets normativos e todo o processamento estatístico.
 * Compartilhado entre API, Web e testes — o mesmo número aparece no relatório, na tela e na exportação.
 *
 * Unidades: diâmetro em cm, altura em m, área basal em m², volume em m³, área em m² (parcela) ou ha (população).
 */

// ───────────────────────── rótulos e presets ─────────────────────────

export const FOREST_PURPOSES = ['SUPPRESSION', 'MANAGEMENT_PLAN', 'PLANTED', 'OTHER'] as const;
export type ForestPurpose = (typeof FOREST_PURPOSES)[number];

export const FOREST_PURPOSE_LABELS: Record<ForestPurpose, string> = {
  SUPPRESSION: 'Supressão de vegetação nativa',
  MANAGEMENT_PLAN: 'Plano de manejo florestal sustentável (PMFS)',
  PLANTED: 'Floresta plantada',
  OTHER: 'Outro (critérios do órgão)',
};

export interface SamplingPreset { targetError: number; confidence: number; source: string; /** Critério geral (sem norma do estado cadastrada): confirmar no TR do órgão. */ generic: boolean }

/** Órgão ambiental estadual (para orientar a conferência do termo de referência). */
export const STATE_AGENCIES: Record<string, string> = {
  CE: 'SEMACE', BA: 'INEMA', PE: 'CPRH', PB: 'SUDEMA', RN: 'IDEMA', PI: 'SEMARH-PI', MA: 'SEMA-MA', AL: 'IMA-AL', SE: 'ADEMA',
};

/**
 * Critérios gerais por finalidade. Supressão sem norma estadual cadastrada usa o critério federal mais exigente
 * (ICMBio IN nº 6/2024 e IBAMA: 10% a 95%), que atende também os órgãos que pedem 90%.
 */
export const SAMPLING_PRESETS: Record<ForestPurpose, SamplingPreset> = {
  SUPPRESSION: { targetError: 10, confidence: 95, generic: true, source: 'Critério federal (ICMBio IN nº 6/2024; IBAMA): erro máximo de 10% a 95% de probabilidade' },
  MANAGEMENT_PLAN: { targetError: 20, confidence: 90, generic: false, source: 'IN MMA nº 1/2009 e Resolução CONAMA nº 507/2024 (Caatinga): erro máximo de 20% a 90% de probabilidade' },
  PLANTED: { targetError: 10, confidence: 95, generic: true, source: 'Critério usual para florestas plantadas: erro máximo de 10% a 95% de probabilidade' },
  OTHER: { targetError: 10, confidence: 90, generic: true, source: 'Defina conforme o termo de referência do órgão' },
};

/** Normas estaduais cadastradas (substituem o critério geral da finalidade). */
const STATE_PRESETS: Record<string, Partial<Record<ForestPurpose, SamplingPreset>>> = {
  BA: {
    SUPPRESSION: { targetError: 10, confidence: 90, generic: false, source: 'INEMA-BA, IN-ATD-002-00: supressão de vegetação nativa — erro máximo de 10% a 90% de probabilidade' },
    PLANTED: { targetError: 10, confidence: 95, generic: false, source: 'INEMA-BA, IN-ATD-002-00: florestas plantadas — erro máximo de 10% a 95% de probabilidade' },
  },
};

/** Critério de erro/probabilidade para a finalidade na UF do inventário. */
export function samplingPreset(purpose: ForestPurpose, state?: string | null): SamplingPreset {
  return (state && STATE_PRESETS[state]?.[purpose]) || SAMPLING_PRESETS[purpose];
}

/** Faixa de área de parcela recomendada pelo órgão, quando houver (m²). */
export function recommendedPlotArea(state: string | null | undefined, biome: string | null | undefined): { min: number; max: number; source: string } | null {
  if (state === 'BA' && (biome === 'Caatinga' || biome === 'Cerrado')) return { min: 400, max: 600, source: 'O INEMA sugere 400 a 600 m² na Caatinga e no Cerrado' };
  return null;
}

export const SAMPLING_METHODS = ['RANDOM', 'SYSTEMATIC', 'CENSUS'] as const;
export type SamplingMethod = (typeof SAMPLING_METHODS)[number];
export const SAMPLING_METHOD_LABELS: Record<SamplingMethod, string> = {
  RANDOM: 'Amostragem casual simples',
  SYSTEMATIC: 'Amostragem sistemática',
  CENSUS: 'Censo (100% das árvores)',
};

export const PLOT_SHAPES = ['RECTANGLE', 'CIRCLE'] as const;
export type PlotShape = (typeof PLOT_SHAPES)[number];

export const MEASURE_POINTS = ['DAP', 'DNB'] as const;
export type MeasurePoint = (typeof MEASURE_POINTS)[number];
export const MEASURE_POINT_LABELS: Record<MeasurePoint, string> = {
  DAP: 'DAP — 1,30 m do solo',
  DNB: 'DNB — 0,30 m do solo (Caatinga)',
};

export const TREE_CONDITIONS = ['ALIVE', 'DEAD'] as const;
export type TreeCondition = (typeof TREE_CONDITIONS)[number];
export const TREE_CONDITION_LABELS: Record<TreeCondition, string> = { ALIVE: 'Viva', DEAD: 'Morta em pé' };

export const THREAT_CATEGORIES = ['CR', 'EN', 'VU'] as const;
export type ThreatCategory = (typeof THREAT_CATEGORIES)[number];
export const THREAT_LABELS: Record<ThreatCategory, string> = { CR: 'Criticamente em perigo', EN: 'Em perigo', VU: 'Vulnerável' };

export const INVENTORY_STATUSES = ['PLANNING', 'FIELD', 'ANALYSIS', 'DONE'] as const;
export type InventoryStatus = (typeof INVENTORY_STATUSES)[number];
export const INVENTORY_STATUS_LABELS: Record<InventoryStatus, string> = {
  PLANNING: 'Planejamento',
  FIELD: 'Em campo',
  ANALYSIS: 'Em análise',
  DONE: 'Concluído',
};

/** Grupos de uso (relação de produtos por espécie exigida pelos órgãos). */
export const USE_GROUPS = ['LENHA', 'ESTACA', 'MOURAO', 'TORA', 'CARVAO', 'OUTRO'] as const;
export type UseGroup = (typeof USE_GROUPS)[number];
export const USE_GROUP_LABELS: Record<UseGroup, string> = {
  LENHA: 'Lenha', ESTACA: 'Estaca', MOURAO: 'Mourão', TORA: 'Tora / madeira serrada', CARVAO: 'Carvão', OUTRO: 'Outro',
};

// ───────────────────────── equações ─────────────────────────

/**
 * Modelos de volume (V em m³, D em cm, H em m). Coeficientes são informados com a fonte (literatura ou órgão):
 * - FORM_FACTOR: V = g · H · f  (g = π·D²/40000)
 * - SCHUMACHER_HALL: log V = b0 + b1·log D + b2·log H
 * - SPURR: log V = b0 + b1·log(D²·H)
 * - SPURR_LINEAR: V = b0 + b1·D²·H
 */
export const VOLUME_MODELS = ['FORM_FACTOR', 'SCHUMACHER_HALL', 'SPURR', 'SPURR_LINEAR'] as const;
export type VolumeModelKind = (typeof VOLUME_MODELS)[number];

export interface VolumeEquation {
  kind: VolumeModelKind;
  /** Fator de forma (FORM_FACTOR). */
  f?: number;
  b0?: number;
  b1?: number;
  b2?: number;
  /** Base do logaritmo dos modelos logarítmicos. */
  log?: 'e' | '10';
  /** Citação obrigatória (literatura ou norma do órgão). */
  source?: string;
}

export const VOLUME_MODEL_LABELS: Record<VolumeModelKind, string> = {
  FORM_FACTOR: 'Fator de forma: V = g · H · f',
  SCHUMACHER_HALL: 'Schumacher-Hall: log V = b0 + b1·log D + b2·log H',
  SPURR: 'Spurr (logarítmico): log V = b0 + b1·log(D²H)',
  SPURR_LINEAR: 'Spurr (linear): V = b0 + b1·D²H',
};

export function equationIssues(eq: VolumeEquation | null | undefined): string[] {
  if (!eq) return ['Defina a equação de volume'];
  const out: string[] = [];
  const need = (k: 'f' | 'b0' | 'b1' | 'b2') => { if (typeof eq[k] !== 'number' || !Number.isFinite(eq[k])) out.push(`Informe ${k}`); };
  if (eq.kind === 'FORM_FACTOR') {
    need('f');
    if (typeof eq.f === 'number' && (eq.f <= 0 || eq.f > 1.2)) out.push('Fator de forma deve estar entre 0 e 1,2');
  } else {
    need('b0'); need('b1');
    if (eq.kind === 'SCHUMACHER_HALL') need('b2');
  }
  if (!eq.source?.trim()) out.push('Cite a fonte da equação (literatura ou norma do órgão)');
  return out;
}

const PI_40000 = Math.PI / 40000;
/** Área seccional (m²) de um fuste de diâmetro D (cm). */
export const basalArea = (d: number) => PI_40000 * d * d;
/** Diâmetro (cm) a partir da circunferência (cm). */
export const capToD = (cap: number) => cap / Math.PI;
/** Diâmetro equivalente de árvore com vários fustes: √Σd². */
export const equivalentDiameter = (ds: number[]) => Math.sqrt(ds.reduce((s, d) => s + d * d, 0));

/** Volume (m³) de um fuste, ou null se a equação estiver incompleta. */
export function stemVolume(d: number, h: number, eq: VolumeEquation): number | null {
  if (!(d > 0) || !(h > 0)) return null;
  const log = eq.log === '10' ? Math.log10 : Math.log;
  const inv = (x: number) => (eq.log === '10' ? 10 ** x : Math.exp(x));
  const { b0 = NaN, b1 = NaN, b2 = NaN } = eq;
  let v: number;
  switch (eq.kind) {
    case 'FORM_FACTOR': v = basalArea(d) * h * (eq.f ?? NaN); break;
    case 'SCHUMACHER_HALL': v = inv(b0 + b1 * log(d) + b2 * log(h)); break;
    case 'SPURR': v = inv(b0 + b1 * log(d * d * h)); break;
    case 'SPURR_LINEAR': v = b0 + b1 * d * d * h; break;
  }
  return Number.isFinite(v) ? Math.max(0, v) : null;
}

/** Biomassa aérea (kg) — Chave et al. (2014), Global Change Biology 20: 3177–3190: 0,0673·(ρD²H)^0,976. */
export const chaveBiomassKg = (d: number, h: number, woodDensity: number) => 0.0673 * (woodDensity * d * d * h) ** 0.976;
/** Fração de carbono na biomassa seca (IPCC, 2006). */
export const CARBON_FRACTION = 0.47;
export const CO2_PER_C = 44 / 12;

// ───────────────────────── t de Student ─────────────────────────

function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const ci of c) ser += ci / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function betacf(a: number, b: number, x: number): number {
  const EPS = 3e-14, FPMIN = 1e-300;
  let c = 1, d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Beta incompleta regularizada I_x(a, b). */
function betai(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** P(|T| > t) com `df` graus de liberdade. */
const twoTailP = (t: number, df: number) => betai(df / 2, 0.5, df / (df + t * t));

/**
 * t de Student bilateral: valor tal que P(|T| ≤ t) = confiança (ex.: 90 → t(0,10; gl)).
 * Para o t unilateral de uma probabilidade p use studentT(2p − 100, gl).
 */
export function studentT(confidencePct: number, df: number): number {
  if (!(df >= 1)) return NaN;
  const alpha = 1 - confidencePct / 100;
  let lo = 0, hi = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (twoTailP(mid, df) > alpha) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// ───────────────────────── processamento ─────────────────────────

export interface TreeInput {
  id?: string;
  plotId: string;
  number?: number | null;
  /** Chave da espécie (taxon) ou null quando não identificada. */
  taxonKey: string | null;
  /** Nome para exibição (científico ou morfoespécie). */
  taxonName: string;
  family?: string | null;
  threat?: ThreatCategory | null;
  /** Diâmetros dos fustes (cm), já convertidos de CAP quando for o caso. */
  diameters: number[];
  height: number | null;
  condition: TreeCondition;
}

export interface PlotInput {
  id: string;
  code: string;
  /** Área da parcela (m²). */
  area: number;
}

export interface InventorySettings {
  method: SamplingMethod;
  /** Área da população (ha) — área de supressão/manejo. */
  totalArea: number;
  /** Diâmetro mínimo de inclusão (cm). */
  minDiameter: number;
  confidence: number;
  targetError: number;
  equation: VolumeEquation | null;
  /** Densidade básica da madeira (g/cm³) — habilita biomassa e carbono. */
  woodDensity?: number | null;
  /** Fator de empilhamento (st/m³) — habilita a conversão para estéreo. */
  stackingFactor?: number | null;
  /** Amplitude das classes de diâmetro (cm). */
  classWidth?: number;
}

export interface TreeMetrics {
  stems: number;
  d: number;
  g: number;
  volume: number | null;
  biomass: number | null;
}

/** Fustes válidos (≥ diâmetro mínimo) e métricas da árvore; null se nenhum fuste entra no critério. */
export function treeMetrics(t: Pick<TreeInput, 'diameters' | 'height'>, s: Pick<InventorySettings, 'minDiameter' | 'equation' | 'woodDensity'>): TreeMetrics | null {
  const ds = t.diameters.filter((d) => d > 0 && d >= s.minDiameter);
  if (!ds.length) return null;
  const h = t.height ?? 0;
  let volume: number | null = 0;
  let biomass: number | null = s.woodDensity ? 0 : null;
  for (const d of ds) {
    const v = s.equation ? stemVolume(d, h, s.equation) : null;
    volume = v === null || volume === null ? null : volume + v;
    if (biomass !== null) biomass = h > 0 ? biomass + chaveBiomassKg(d, h, s.woodDensity!) : null;
  }
  return { stems: ds.length, d: equivalentDiameter(ds), g: ds.reduce((sum, d) => sum + basalArea(d), 0), volume, biomass };
}

export interface TreeWarning { treeId?: string; plotId: string; number?: number | null; message: string }

/** Conferências de campo: valores fora do comum que costumam ser erro de digitação. */
export function treeWarnings(t: TreeInput, s: Pick<InventorySettings, 'minDiameter'>): string[] {
  const out: string[] = [];
  const max = Math.max(0, ...t.diameters);
  if (!t.diameters.length || max <= 0) out.push('Sem diâmetro');
  else if (max < s.minDiameter) out.push(`Abaixo do diâmetro mínimo (${s.minDiameter} cm): não entra no cálculo`);
  if (max > 150) out.push(`Diâmetro muito alto (${round(max, 1)} cm) — confira CAP × DAP`);
  if (t.height === null || !(t.height > 0)) out.push('Sem altura');
  else {
    if (t.height > 45) out.push(`Altura muito alta (${t.height} m)`);
    if (max > 0 && t.height / max > 3) out.push('Altura desproporcional ao diâmetro — confira');
  }
  if (!t.taxonKey && t.condition === 'ALIVE') out.push('Espécie não identificada');
  if (t.diameters.length > 30) out.push('Muitos fustes — confira');
  return out;
}

export interface SamplingStats {
  n: number;
  /** Número de unidades possíveis na população (N). */
  populationUnits: number | null;
  finite: boolean;
  mean: number;
  variance: number;
  sd: number;
  cv: number;
  stdError: number;
  t: number;
  absError: number;
  relError: number;
  ciLow: number;
  ciHigh: number;
  total: number | null;
  totalLow: number | null;
  totalHigh: number | null;
  /** Estimativa mínima confiável do total (t unilateral). */
  minReliableTotal: number | null;
  /** Parcelas necessárias para atingir o erro admitido. */
  requiredN: number | null;
  meetsTarget: boolean;
}

/**
 * Estatística da amostragem casual simples (também aplicada à sistemática) sobre valores por hectare de cada parcela.
 * Correção para população finita quando a fração amostrada passa de 5%.
 */
export function samplingStats(values: number[], opts: { plotArea: number; totalArea: number; confidence: number; targetError: number }): SamplingStats | null {
  const n = values.length;
  if (n < 2) return null;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);
  const cv = mean > 0 ? (sd / mean) * 100 : 0;
  const N = opts.totalArea > 0 && opts.plotArea > 0 ? (opts.totalArea * 10_000) / opts.plotArea : null;
  const fraction = N ? n / N : 0;
  const finite = fraction > 0.05;
  const stdError = (sd / Math.sqrt(n)) * (finite ? Math.sqrt(Math.max(0, 1 - fraction)) : 1);
  const t = studentT(opts.confidence, n - 1);
  const absError = t * stdError;
  const relError = mean > 0 ? (absError / mean) * 100 : 0;
  const area = opts.totalArea > 0 ? opts.totalArea : null;
  const tOne = studentT(2 * opts.confidence - 100, n - 1);

  // n necessário (iterativo no t)
  let requiredN: number | null = null;
  if (mean > 0 && opts.targetError > 0) {
    let guess = n;
    for (let i = 0; i < 30; i++) {
      const ti = studentT(opts.confidence, Math.max(1, guess - 1));
      const inf = (ti * ti * cv * cv) / (opts.targetError * opts.targetError);
      const next = N && finite ? (ti * ti * cv * cv) / (opts.targetError ** 2 + (ti * ti * cv * cv) / N) : inf;
      const rounded = Math.max(2, Math.ceil(next));
      if (rounded === guess) break;
      guess = rounded;
    }
    requiredN = guess;
  }
  return {
    n, populationUnits: N ? Math.round(N * 10) / 10 : null, finite, mean, variance, sd, cv, stdError, t, absError, relError,
    ciLow: mean - absError, ciHigh: mean + absError,
    total: area ? mean * area : null,
    totalLow: area ? (mean - absError) * area : null,
    totalHigh: area ? (mean + absError) * area : null,
    minReliableTotal: area ? Math.max(0, mean - tOne * stdError) * area : null,
    requiredN,
    meetsTarget: relError <= opts.targetError,
  };
}

export interface PhytoRow {
  taxonKey: string;
  name: string;
  family: string | null;
  threat: ThreatCategory | null;
  dead: boolean;
  n: number;
  plots: number;
  da: number; dr: number;
  fa: number; fr: number;
  doa: number; dor: number;
  ivc: number; ivi: number;
  /** Volume (m³/ha) e total (m³). */
  volumeHa: number | null;
  volumeTotal: number | null;
}

export interface DiameterClass {
  from: number;
  to: number;
  center: number;
  nHa: number;
  gHa: number;
  volumeHa: number | null;
}

export interface PlotResult {
  plotId: string;
  code: string;
  area: number;
  trees: number;
  nHa: number;
  gHa: number;
  volumeHa: number | null;
  biomassHa: number | null;
}

export interface InventoryResults {
  sampledArea: number;
  treeCount: number;
  excludedCount: number;
  plots: PlotResult[];
  /** Média por hectare e totais na área da população. */
  perHa: { n: number; g: number; volume: number | null; biomass: number | null; carbon: number | null; co2: number | null };
  totals: { n: number | null; g: number | null; volume: number | null; stere: number | null; biomass: number | null; carbon: number | null; co2: number | null };
  sampling: SamplingStats | null;
  /** Variável da estatística: volume (m³/ha) ou, sem equação válida, área basal (m²/ha). */
  samplingVariable: 'volume' | 'basalArea';
  phyto: PhytoRow[];
  diversity: { species: number; families: number; shannon: number; simpson: number; pielou: number | null };
  classes: DiameterClass[];
  dendrometry: { meanD: number; maxD: number; meanH: number | null; maxH: number | null };
  threatened: PhytoRow[];
  warnings: TreeWarning[];
  equationIssues: string[];
  /** Árvores no critério sem volume (ex.: sem altura) — com alguma, volume e totais ficam em branco. */
  volumeMissing: number;
}

export const DEAD_KEY = 'morta';
export const UNKNOWN_KEY = 'indeterminada';

/** Processa o inventário: parcelas → por hectare → estatística, fitossociologia, diversidade e classes. */
export function processInventory(plots: PlotInput[], trees: TreeInput[], s: InventorySettings): InventoryResults {
  const census = s.method === 'CENSUS';
  const sampledArea = census ? s.totalArea : plots.reduce((a, p) => a + p.area, 0) / 10_000; // ha
  const eqIssues = equationIssues(s.equation);
  const equation = eqIssues.length ? null : s.equation;
  const settings = { ...s, equation };
  const warnings: TreeWarning[] = [];
  const plotAgg = new Map(plots.map((p) => [p.id, { p, trees: 0, g: 0, v: 0 as number | null, b: 0 as number | null }]));
  const taxa = new Map<string, { name: string; family: string | null; threat: ThreatCategory | null; dead: boolean; n: number; plots: Set<string>; g: number; v: number | null }>();
  const included: Array<{ t: TreeInput; m: TreeMetrics }> = [];
  let excluded = 0;

  for (const t of trees) {
    for (const message of treeWarnings(t, s)) warnings.push({ treeId: t.id, plotId: t.plotId, number: t.number, message });
    const m = treeMetrics(t, settings);
    const agg = plotAgg.get(t.plotId);
    if (!m || !agg) { excluded++; continue; }
    included.push({ t, m });
    agg.trees++;
    agg.g += m.g;
    agg.v = agg.v === null || m.volume === null ? null : agg.v + m.volume;
    agg.b = agg.b === null || m.biomass === null ? null : agg.b + m.biomass;
    const dead = t.condition === 'DEAD';
    const key = dead ? DEAD_KEY : t.taxonKey ?? `${UNKNOWN_KEY}:${t.taxonName.trim().toLowerCase() || '?'}`;
    const row = taxa.get(key) ?? { name: dead ? 'Morta em pé' : t.taxonName || 'Indeterminada', family: dead ? null : t.family ?? null, threat: dead ? null : t.threat ?? null, dead, n: 0, plots: new Set<string>(), g: 0, v: 0 };
    row.n++;
    row.plots.add(t.plotId);
    row.g += m.g;
    row.v = row.v === null || m.volume === null ? null : row.v + m.volume;
    taxa.set(key, row);
  }

  const plotResults: PlotResult[] = [...plotAgg.values()].map(({ p, trees: count, g, v, b }) => {
    const k = census ? 1 / Math.max(s.totalArea, 1e-9) : 10_000 / p.area;
    return { plotId: p.id, code: p.code, area: p.area, trees: count, nHa: count * k, gHa: g * k, volumeHa: v === null ? null : v * k, biomassHa: b === null ? null : (b / 1000) * k };
  });

  const totalN = included.length;
  const totalG = included.reduce((a, x) => a + x.m.g, 0);
  const totalV = included.every((x) => x.m.volume !== null) ? included.reduce((a, x) => a + (x.m.volume ?? 0), 0) : null;
  const totalB = included.every((x) => x.m.biomass !== null) && s.woodDensity ? included.reduce((a, x) => a + (x.m.biomass ?? 0), 0) / 1000 : null; // t
  const area = sampledArea > 0 ? sampledArea : 1;
  const perHa = {
    n: totalN / area,
    g: totalG / area,
    volume: totalV === null ? null : totalV / area,
    biomass: totalB === null ? null : totalB / area,
    carbon: totalB === null ? null : (totalB * CARBON_FRACTION) / area,
    co2: totalB === null ? null : (totalB * CARBON_FRACTION * CO2_PER_C) / area,
  };
  const pop = s.totalArea > 0 ? s.totalArea : null;
  const scale = (v: number | null) => (v === null || pop === null ? null : v * pop);

  // Estatística: sobre o volume por hectare (ou área basal, se não houver equação)
  const meanPlotArea = plots.length ? plots.reduce((a, p) => a + p.area, 0) / plots.length : 0;
  // Uma só variável para todas as parcelas: volume só quando todas têm volume calculado
  const useVolume = !!equation && plotResults.length > 0 && plotResults.every((p) => p.volumeHa !== null);
  const variable = plotResults.map((p) => (useVolume ? (p.volumeHa as number) : p.gHa));
  const sampling = census || plotResults.length < 2 ? null : samplingStats(variable, { plotArea: meanPlotArea, totalArea: s.totalArea, confidence: s.confidence, targetError: s.targetError });

  // Fitossociologia
  const nPlots = census ? 1 : Math.max(plots.length, 1);
  const sumFa = [...taxa.values()].reduce((a, r) => a + (census ? 100 : (r.plots.size / nPlots) * 100), 0);
  const phyto: PhytoRow[] = [...taxa.entries()].map(([taxonKey, r]) => {
    const fa = census ? 100 : (r.plots.size / nPlots) * 100;
    const dr = totalN ? (r.n / totalN) * 100 : 0;
    const fr = sumFa ? (fa / sumFa) * 100 : 0;
    const dor = totalG ? (r.g / totalG) * 100 : 0;
    return {
      taxonKey, name: r.name, family: r.family, threat: r.threat, dead: r.dead, n: r.n, plots: r.plots.size,
      da: r.n / area, dr, fa, fr, doa: r.g / area, dor, ivc: dr + dor, ivi: dr + fr + dor,
      volumeHa: r.v === null ? null : r.v / area, volumeTotal: r.v === null || pop === null ? null : (r.v / area) * pop,
    };
  }).sort((a, b) => b.ivi - a.ivi || b.n - a.n);

  // Diversidade (somente vivas)
  const alive = phyto.filter((r) => !r.dead);
  const nAlive = alive.reduce((a, r) => a + r.n, 0);
  const shannon = nAlive ? -alive.reduce((a, r) => a + (r.n / nAlive) * Math.log(r.n / nAlive), 0) : 0;
  const simpson = nAlive > 1 ? 1 - alive.reduce((a, r) => a + r.n * (r.n - 1), 0) / (nAlive * (nAlive - 1)) : 0;
  const families = new Set(alive.map((r) => r.family).filter(Boolean)).size;

  // Classes de diâmetro (diâmetro equivalente)
  const width = s.classWidth && s.classWidth > 0 ? s.classWidth : 5;
  const classMap = new Map<number, { n: number; g: number; v: number | null }>();
  for (const { m } of included) {
    const idx = Math.floor((m.d - s.minDiameter) / width);
    const c = classMap.get(idx) ?? { n: 0, g: 0, v: 0 };
    c.n++; c.g += m.g; c.v = c.v === null || m.volume === null ? null : c.v + m.volume;
    classMap.set(idx, c);
  }
  const maxIdx = Math.max(-1, ...classMap.keys());
  const classes: DiameterClass[] = Array.from({ length: maxIdx + 1 }, (_, i) => {
    const c = classMap.get(i) ?? { n: 0, g: 0, v: 0 };
    const from = s.minDiameter + i * width;
    return { from, to: from + width, center: from + width / 2, nHa: c.n / area, gHa: c.g / area, volumeHa: c.v === null ? null : c.v / area };
  });

  const heights = included.map((x) => x.t.height).filter((h): h is number => !!h && h > 0);
  return {
    sampledArea,
    treeCount: totalN,
    excludedCount: excluded,
    plots: plotResults,
    perHa,
    totals: {
      n: scale(perHa.n), g: scale(perHa.g), volume: scale(perHa.volume),
      stere: s.stackingFactor && perHa.volume !== null && pop !== null ? perHa.volume * pop * s.stackingFactor : null,
      biomass: scale(perHa.biomass), carbon: scale(perHa.carbon), co2: scale(perHa.co2),
    },
    sampling,
    samplingVariable: useVolume ? 'volume' : 'basalArea',
    phyto,
    diversity: { species: alive.length, families, shannon, simpson, pielou: alive.length > 1 ? shannon / Math.log(alive.length) : null },
    classes,
    dendrometry: {
      meanD: totalN ? included.reduce((a, x) => a + x.m.d, 0) / totalN : 0,
      maxD: Math.max(0, ...included.map((x) => x.m.d)),
      meanH: heights.length ? heights.reduce((a, b) => a + b, 0) / heights.length : null,
      maxH: heights.length ? Math.max(...heights) : null,
    },
    threatened: phyto.filter((r) => r.threat),
    warnings,
    equationIssues: eqIssues,
    volumeMissing: equation ? included.filter((x) => x.m.volume === null).length : 0,
  };
}

/** Área (m²) da parcela pela forma: retângulo (largura × comprimento) ou círculo (raio). */
export function plotArea(shape: PlotShape, a: number, b?: number | null) {
  return shape === 'CIRCLE' ? Math.PI * a * a : a * (b ?? a);
}

export function round(v: number, digits = 2) {
  const k = 10 ** digits;
  return Math.round(v * k) / k;
}

/** "1.234,56" (pt-BR) com casas fixas. */
export const formatNumber = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
