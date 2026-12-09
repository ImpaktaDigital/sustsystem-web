import { describe, expect, it } from 'vitest';
import {
  recommendedPlotArea, samplingPreset, basalArea, capToD, chaveBiomassKg, equationIssues, equivalentDiameter, plotArea, processInventory, samplingStats, stemVolume, studentT,
  type InventorySettings, type TreeInput,
} from './forest';

describe('t de Student', () => {
  it('confere com a tabela', () => {
    expect(studentT(95, 10)).toBeCloseTo(2.228, 3);
    expect(studentT(90, 10)).toBeCloseTo(1.812, 3);
    expect(studentT(90, 1)).toBeCloseTo(6.314, 3);
    expect(studentT(90, 4)).toBeCloseTo(2.132, 3);
    expect(studentT(95, 29)).toBeCloseTo(2.045, 3);
    expect(studentT(99, 5)).toBeCloseTo(4.032, 3);
    expect(studentT(80, 10)).toBeCloseTo(1.372, 3); // unilateral de 90%
    expect(studentT(95, 100000)).toBeCloseTo(1.96, 2);
  });
});

describe('dendrometria e equações', () => {
  it('CAP, área basal e diâmetro equivalente', () => {
    expect(capToD(31.4159)).toBeCloseTo(10, 3);
    expect(basalArea(10)).toBeCloseTo(0.007854, 6);
    expect(equivalentDiameter([3, 4])).toBe(5);
  });

  it('volume pelos modelos', () => {
    expect(stemVolume(20, 10, { kind: 'FORM_FACTOR', f: 0.7 })).toBeCloseTo(basalArea(20) * 10 * 0.7, 9);
    // ln V = -10 + 2 ln D + 1 ln H  →  V = e^-10 · D² · H
    expect(stemVolume(20, 10, { kind: 'SCHUMACHER_HALL', b0: -10, b1: 2, b2: 1 })).toBeCloseTo(Math.exp(-10) * 400 * 10, 9);
    expect(stemVolume(20, 10, { kind: 'SCHUMACHER_HALL', b0: -4, b1: 2, b2: 1, log: '10' })).toBeCloseTo(1e-4 * 400 * 10, 9);
    expect(stemVolume(20, 10, { kind: 'SPURR', b0: -10, b1: 1 })).toBeCloseTo(Math.exp(-10) * 4000, 9);
    expect(stemVolume(20, 10, { kind: 'SPURR_LINEAR', b0: 0.01, b1: 0.00004 })).toBeCloseTo(0.01 + 0.00004 * 4000, 9);
    expect(stemVolume(0, 10, { kind: 'FORM_FACTOR', f: 0.7 })).toBeNull();
  });

  it('exige coeficientes e fonte', () => {
    expect(equationIssues({ kind: 'FORM_FACTOR', f: 0.7 })).toEqual(['Cite a fonte da equação (literatura ou norma do órgão)']);
    expect(equationIssues({ kind: 'SCHUMACHER_HALL', b0: 1, b1: 2, source: 'x' })).toEqual(['Informe b2']);
    expect(equationIssues({ kind: 'FORM_FACTOR', f: 0.7, source: 'Órgão' })).toEqual([]);
  });

  it('biomassa de Chave et al. (2014)', () => {
    expect(chaveBiomassKg(20, 10, 0.6)).toBeCloseTo(0.0673 * (0.6 * 400 * 10) ** 0.976, 9);
  });

  it('área da parcela', () => {
    expect(plotArea('RECTANGLE', 20, 20)).toBe(400);
    expect(plotArea('CIRCLE', 10)).toBeCloseTo(314.159, 3);
  });
});

describe('estatística da amostragem', () => {
  it('casual simples, população infinita', () => {
    const s = samplingStats([10, 12, 8, 11, 9], { plotArea: 400, totalArea: 1000, confidence: 90, targetError: 10 })!;
    expect(s.mean).toBe(10);
    expect(s.variance).toBeCloseTo(2.5, 9);
    expect(s.cv).toBeCloseTo(15.811, 3);
    expect(s.finite).toBe(false); // 5 de 25.000 unidades
    expect(s.stdError).toBeCloseTo(0.70711, 4);
    expect(s.relError).toBeCloseTo(2.132 * 7.0711, 1);
    expect(s.meetsTarget).toBe(false);
    expect(s.total).toBeCloseTo(10_000, 6);
    expect(s.minReliableTotal).toBeCloseTo((10 - studentT(80, 4) * s.stdError) * 1000, 6);
    // n = t²CV²/E² iterando o t: converge perto de 8 parcelas
    expect(s.requiredN).toBeGreaterThanOrEqual(7);
    expect(s.requiredN).toBeLessThanOrEqual(9);
  });

  it('aplica correção de população finita acima de 5%', () => {
    const s = samplingStats([10, 12, 8, 11, 9], { plotArea: 400, totalArea: 0.4, confidence: 90, targetError: 10 })!;
    expect(s.populationUnits).toBe(10);
    expect(s.finite).toBe(true);
    expect(s.stdError).toBeCloseTo(0.70711 * Math.sqrt(0.5), 4);
  });
});

describe('processamento do inventário', () => {
  const settings: InventorySettings = {
    method: 'RANDOM', totalArea: 10, minDiameter: 5, confidence: 90, targetError: 20,
    equation: { kind: 'FORM_FACTOR', f: 0.5, source: 'teste' }, woodDensity: 0.8, stackingFactor: 3, classWidth: 5,
  };
  const plots = [{ id: 'p1', code: 'P01', area: 400 }, { id: 'p2', code: 'P02', area: 400 }];
  const tree = (plotId: string, taxonKey: string | null, d: number[], h: number, extra: Partial<TreeInput> = {}): TreeInput => ({
    plotId, taxonKey, taxonName: taxonKey ?? 'Morfoespécie 1', family: taxonKey ? `F-${taxonKey}` : null, diameters: d, height: h, condition: 'ALIVE', ...extra,
  });
  const trees = [
    tree('p1', 'a', [10], 6),
    tree('p1', 'a', [8, 6], 5), // fuste múltiplo → D eq. = 10
    tree('p1', 'b', [12], 7, { threat: 'VU' }),
    tree('p1', 'b', [4], 3), // abaixo do mínimo
    tree('p2', 'a', [15], 8),
    tree('p2', null, [6], 4, { taxonName: 'Morfoespécie 1' }),
    tree('p2', null, [7], 4, { condition: 'DEAD' }),
  ];
  const r = processInventory(plots, trees, settings);

  it('inclui só fustes ≥ mínimo e calcula por hectare', () => {
    expect(r.treeCount).toBe(6);
    expect(r.excludedCount).toBe(1);
    expect(r.sampledArea).toBeCloseTo(0.08, 9);
    expect(r.perHa.n).toBeCloseTo(6 / 0.08, 6);
    const g = basalArea(10) + basalArea(8) + basalArea(6) + basalArea(12) + basalArea(15) + basalArea(6) + basalArea(7);
    expect(r.perHa.g).toBeCloseTo(g / 0.08, 9);
    expect(r.plots[0]).toMatchObject({ code: 'P01', trees: 3 });
    expect(r.plots[0].nHa).toBeCloseTo(75, 9);
    expect(r.samplingVariable).toBe('volume');
    expect(r.totals.stere).toBeCloseTo(r.totals.volume! * 3, 9);
    expect(r.totals.carbon).toBeCloseTo(r.totals.biomass! * 0.47, 9);
  });

  it('fitossociologia soma 100% / 300', () => {
    const sum = (k: 'dr' | 'fr' | 'dor' | 'ivi') => r.phyto.reduce((a, x) => a + x[k], 0);
    expect(sum('dr')).toBeCloseTo(100, 9);
    expect(sum('fr')).toBeCloseTo(100, 9);
    expect(sum('dor')).toBeCloseTo(100, 9);
    expect(sum('ivi')).toBeCloseTo(300, 9);
    const a = r.phyto.find((x) => x.taxonKey === 'a')!;
    expect(a).toMatchObject({ n: 3, plots: 2, fa: 100 });
    expect(r.phyto.find((x) => x.dead)?.name).toBe('Morta em pé');
    expect(r.threatened.map((x) => x.taxonKey)).toEqual(['b']);
  });

  it('diversidade só com vivas', () => {
    // vivas: a=3, b=1, morfo=1 → N=5
    const p = [3 / 5, 1 / 5, 1 / 5];
    expect(r.diversity.species).toBe(3);
    expect(r.diversity.shannon).toBeCloseTo(-p.reduce((s, x) => s + x * Math.log(x), 0), 9);
    expect(r.diversity.simpson).toBeCloseTo(1 - (3 * 2) / (5 * 4), 9);
    expect(r.diversity.pielou).toBeCloseTo(r.diversity.shannon / Math.log(3), 9);
  });

  it('classes de diâmetro a partir do mínimo', () => {
    expect(r.classes.map((c) => [c.from, c.to])).toEqual([[5, 10], [10, 15], [15, 20]]);
    expect(r.classes[0].nHa * 0.08).toBeCloseTo(2, 9); // 6 e 7 cm
    expect(r.classes[1].nHa * 0.08).toBeCloseTo(3, 9); // 10, 10 (eq.) e 12
  });

  it('avisos de campo', () => {
    expect(r.warnings.some((w) => /Abaixo do diâmetro mínimo/.test(w.message))).toBe(true);
    expect(r.warnings.some((w) => w.message === 'Espécie não identificada')).toBe(true);
  });

  it('sem equação válida usa área basal e avisa', () => {
    const x = processInventory(plots, trees, { ...settings, equation: { kind: 'FORM_FACTOR', f: 0.5 } });
    expect(x.samplingVariable).toBe('basalArea');
    expect(x.perHa.volume).toBeNull();
    expect(x.equationIssues.length).toBe(1);
  });

  it('árvore sem altura: estatística toda sobre área basal (sem misturar variáveis)', () => {
    const x = processInventory(plots, [...trees, tree('p1', 'a', [9], 0)], settings);
    expect(x.volumeMissing).toBe(1);
    expect(x.samplingVariable).toBe('basalArea');
    expect(x.sampling!.mean).toBeCloseTo((x.plots[0].gHa + x.plots[1].gHa) / 2, 9);
    expect(x.perHa.volume).toBeNull();
    expect(r.volumeMissing).toBe(0);
  });
});

describe('critérios por UF', () => {
  it('BA usa o INEMA; CE e demais usam o critério federal com aviso', () => {
    expect(samplingPreset('SUPPRESSION', 'BA')).toMatchObject({ targetError: 10, confidence: 90, generic: false });
    expect(samplingPreset('SUPPRESSION', 'CE')).toMatchObject({ targetError: 10, confidence: 95, generic: true });
    expect(samplingPreset('MANAGEMENT_PLAN', 'CE')).toMatchObject({ targetError: 20, confidence: 90, generic: false });
    expect(recommendedPlotArea('BA', 'Caatinga')?.min).toBe(400);
    expect(recommendedPlotArea('CE', 'Caatinga')).toBeNull();
  });
});
