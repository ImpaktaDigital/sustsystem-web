import { Button, Group, Text } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { ForestInventoryDetail, InventoryResultsResponse } from '../api/types';
import {
  FOREST_PURPOSE_LABELS, formatNumber, MEASURE_POINT_LABELS, SAMPLING_METHOD_LABELS, USE_GROUP_LABELS, VOLUME_MODEL_LABELS, type UseGroup, type VolumeEquation,
} from '../lib/shared';
import { isTaxon } from './ResultsPanels';

const f = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : formatNumber(v, d));

function equationText(eq: VolumeEquation) {
  const L = eq.log === '10' ? 'log' : 'ln';
  const c = (v: number | undefined) => formatNumber(v ?? 0, 6);
  switch (eq.kind) {
    case 'FORM_FACTOR': return `V = g · H · ${c(eq.f)}`;
    case 'SCHUMACHER_HALL': return `${L} V = ${c(eq.b0)} + ${c(eq.b1)} · ${L} D + ${c(eq.b2)} · ${L} H`;
    case 'SPURR': return `${L} V = ${c(eq.b0)} + ${c(eq.b1)} · ${L}(D² · H)`;
    case 'SPURR_LINEAR': return `V = ${c(eq.b0)} + ${c(eq.b1)} · D² · H`;
  }
}

const H = ({ children }: { children: ReactNode }) => <h3 className="report-h">{children}</h3>;

/**
 * Relatório para impressão (Imprimir → Salvar como PDF): metodologia, estatística, fitossociologia, produtos e espécies ameaçadas —
 * os itens cobrados pelo INEMA (IN-ATD-002-00) e pela IN MMA 01/2009. O texto da metodologia é montado a partir das configurações.
 */
export function ReportView({ inv, r }: { inv: ForestInventoryDetail; r: InventoryResultsResponse }) {
  const x = r.results;
  const s = x.sampling;
  const census = inv.method === 'CENSUS';
  const unit = x.samplingVariable === 'volume' ? 'm³/ha' : 'm²/ha';
  const plotDesc = inv.plotShape === 'CIRCLE' ? `circulares de raio ${f(inv.plotDimA, 2)} m` : `retangulares de ${f(inv.plotDimA, 0)} × ${f(inv.plotDimB, 0)} m`;
  // Quem assina: o responsável do inventário ou, se ele não tiver CREA, o engenheiro responsável pelo empreendimento
  const signer = inv.technicalResponsible ?? (inv.responsible ? { ...inv.responsible, crea: inv.responsible.crea ?? null } : null);
  const measured = inv.measuresCircumference ? `circunferência (${inv.measurePoint === 'DAP' ? 'CAP' : 'CNB'}), convertida em diâmetro (d = C/π)` : 'diâmetro';
  return (
    <div className="forest-report">
      <Group justify="flex-end" className="no-print" mb="md">
        <Text fz="xs" c="dimmed">Use "Salvar como PDF" na janela de impressão.</Text>
        <Button leftSection={<IconPrinter size={16} />} onClick={() => window.print()}>Imprimir relatório</Button>
      </Group>
      <h2 className="report-title">Inventário florestal — {inv.title}</h2>
      <p className="report-meta">
        {inv.enterprise.name}{inv.enterprise.city ? ` · ${inv.enterprise.city}/${inv.enterprise.state}` : ''} · {FOREST_PURPOSE_LABELS[inv.purpose]}
        {signer ? ` · Responsável técnico: ${signer.name}${signer.crea ? ` (${signer.crea})` : ''}` : ''}{inv.process?.processNumber ? ` · Processo ${inv.process.processNumber}` : ''}
      </p>

      <H>1. Metodologia</H>
      <p>
        {census
          ? `Foi realizado o censo (inventário 100%) das árvores na área de ${f(inv.totalArea, 4)} ha.`
          : `Foi adotada a amostragem ${inv.method === 'SYSTEMATIC' ? 'sistemática' : 'casual simples'} com ${x.plots.length} parcelas ${plotDesc} (${f(inv.plotArea, 0)} m²), totalizando ${f(x.sampledArea, 4)} ha amostrados numa população de ${f(inv.totalArea, 4)} ha${inv.population ? ` (${inv.population.name})` : ''}. O erro máximo admitido é de ${f(inv.targetError, 0)}% a ${inv.confidence}% de probabilidade.`}
        {' '}Foram medidas todas as árvores com {MEASURE_POINT_LABELS[inv.measurePoint].split(' — ')[0]} ≥ {f(inv.minDiameter, 1)} cm ({MEASURE_POINT_LABELS[inv.measurePoint].split(' — ')[1]}), por meio da {measured}.
        Árvores com mais de um fuste tiveram cada fuste medido; usou-se o diâmetro equivalente (√Σd²) na área basal e a soma dos volumes dos fustes.
        {inv.biome && ` Bioma: ${inv.biome}${inv.vegetationType ? `, ${inv.vegetationType}` : ''}.`}
      </p>
      {inv.volumeEquation ? (
        <p>Volume estimado pelo modelo {VOLUME_MODEL_LABELS[inv.volumeEquation.kind].split(":")[0].split(" (")[0]}: <b>{equationText(inv.volumeEquation)}</b> (V em m³, D em cm, H em m). Fonte: {inv.volumeEquation.source}.</p>
      ) : <p>Sem equação de volume: a estatística foi feita sobre a área basal.</p>}
      <p>
        Identificação botânica conforme a Flora e Funga do Brasil (Jardim Botânico do Rio de Janeiro); status de ameaça pela Portaria MMA nº 148/2022
        {inv.state ? ` e pela lista oficial do estado (${inv.state}), quando houver` : ''}. Parâmetros fitossociológicos segundo Mueller-Dombois &amp; Ellenberg (1974);
        diversidade pelos índices de Shannon (H'), Simpson e Pielou (J).
        {inv.woodDensity ? ` Biomassa pela equação pantropical de Chave et al. (2014) com densidade básica de ${f(inv.woodDensity, 3)} g/cm³; carbono = 47% da biomassa.` : ''}
      </p>

      <H>2. Resultados gerais</H>
      <table className="report-table">
        <tbody>
          <tr><td>Árvores medidas (no critério)</td><td>{x.treeCount}{x.excludedCount ? ` (+${x.excludedCount} abaixo do mínimo)` : ''}</td></tr>
          <tr><td>Densidade</td><td>{f(x.perHa.n, 0)} árv./ha</td></tr>
          <tr><td>Área basal</td><td>{f(x.perHa.g, 4)} m²/ha · {f(x.totals.g, 2)} m² na área</td></tr>
          <tr><td>Volume</td><td>{f(x.perHa.volume, 4)} m³/ha · {f(x.totals.volume, 2)} m³ na área{x.totals.stere !== null ? ` · ${f(x.totals.stere, 2)} st (fator ${f(inv.stackingFactor, 2)})` : ''}</td></tr>
          {x.perHa.biomass !== null && <tr><td>Biomassa / carbono / CO₂e</td><td>{f(x.totals.biomass, 2)} t · {f(x.totals.carbon, 2)} t C · {f(x.totals.co2, 2)} t CO₂e</td></tr>}
          <tr><td>DAP médio / máximo</td><td>{f(x.dendrometry.meanD, 1)} / {f(x.dendrometry.maxD, 1)} cm</td></tr>
          {x.dendrometry.meanH !== null && <tr><td>Altura média / máxima</td><td>{f(x.dendrometry.meanH, 1)} / {f(x.dendrometry.maxH, 1)} m</td></tr>}
          <tr><td>Riqueza</td><td>{x.diversity.species} espécies em {x.diversity.families} famílias · H' = {f(x.diversity.shannon, 3)} · Simpson = {f(x.diversity.simpson, 3)}{x.diversity.pielou !== null ? ` · J = ${f(x.diversity.pielou, 3)}` : ''}</td></tr>
        </tbody>
      </table>

      {s && (
        <>
          <H>3. Estatística da amostragem</H>
          <table className="report-table">
            <tbody>
              <tr><td>n (parcelas) / N (possíveis)</td><td>{s.n} / {s.populationUnits !== null ? f(s.populationUnits, 0) : '—'} {s.finite ? '(população finita)' : '(população infinita)'}</td></tr>
              <tr><td>Média</td><td>{f(s.mean, 4)} {unit}</td></tr>
              <tr><td>Variância</td><td>{f(s.variance, 4)}</td></tr>
              <tr><td>Desvio padrão</td><td>{f(s.sd, 4)} {unit}</td></tr>
              <tr><td>Coeficiente de variação</td><td>{f(s.cv, 2)}%</td></tr>
              <tr><td>Erro padrão</td><td>{f(s.stdError, 4)} {unit}</td></tr>
              <tr><td>t ({100 - inv.confidence}%; {s.n - 1} gl)</td><td>{f(s.t, 4)}</td></tr>
              <tr><td>Erro absoluto / relativo</td><td>{f(s.absError, 4)} {unit} / <b>{f(s.relError, 2)}%</b> (admitido {f(inv.targetError, 0)}%) — {s.meetsTarget ? 'atende' : 'não atende'}</td></tr>
              <tr><td>IC da média ({inv.confidence}%)</td><td>{f(s.ciLow, 4)} ≤ μ ≤ {f(s.ciHigh, 4)} {unit}</td></tr>
              {s.total !== null && <tr><td>IC do total ({inv.confidence}%)</td><td>{f(s.totalLow, 2)} ≤ X ≤ {f(s.totalHigh, 2)} {unit.replace('/ha', '')}</td></tr>}
              {s.minReliableTotal !== null && <tr><td>Estimativa mínima confiável</td><td>{f(s.minReliableTotal, 2)} {unit.replace('/ha', '')}</td></tr>}
              {s.requiredN !== null && <tr><td>Intensidade amostral necessária</td><td>{s.requiredN} parcelas</td></tr>}
            </tbody>
          </table>
        </>
      )}

      <H>{s ? 4 : 3}. Fitossociologia</H>
      <table className="report-table compact">
        <thead><tr><th>Espécie</th><th>Família</th><th>N</th><th>DA</th><th>DR</th><th>FA</th><th>FR</th><th>DoA</th><th>DoR</th><th>IVC</th><th>IVI</th><th>V (m³)</th></tr></thead>
        <tbody>
          {x.phyto.map((p) => (
            <tr key={p.taxonKey}>
              <td>{isTaxon(p.taxonKey) ? <i>{p.name}</i> : p.name}{p.threat || r.species[p.taxonKey]?.stateThreat ? ` (${p.threat ?? r.species[p.taxonKey]?.stateThreat})` : ''}</td>
              <td>{p.family ?? '—'}</td><td>{p.n}</td><td>{f(p.da, 1)}</td><td>{f(p.dr, 2)}</td><td>{f(p.fa, 1)}</td><td>{f(p.fr, 2)}</td><td>{f(p.doa, 4)}</td><td>{f(p.dor, 2)}</td><td>{f(p.ivc, 2)}</td><td>{f(p.ivi, 2)}</td><td>{f(p.volumeTotal, 2)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <H>{s ? 5 : 4}. Distribuição diamétrica</H>
      <table className="report-table compact">
        <thead><tr><th>Classe (cm)</th><th>N/ha</th><th>G (m²/ha)</th><th>V (m³/ha)</th></tr></thead>
        <tbody>{x.classes.map((c) => <tr key={c.from}><td>{f(c.from, 0)}–{f(c.to, 0)}</td><td>{f(c.nHa, 1)}</td><td>{f(c.gHa, 4)}</td><td>{f(c.volumeHa, 4)}</td></tr>)}</tbody>
      </table>

      {r.products && (
        <>
          <H>{s ? 6 : 5}. Produtos por espécie</H>
          <table className="report-table compact">
            <thead><tr><th>Espécie</th><th>Nome popular</th><th>Grupo de uso</th><th>Volume (m³)</th>{inv.stackingFactor ? <th>Estéreo (st)</th> : null}</tr></thead>
            <tbody>
              {x.phyto.filter((p) => !p.dead).map((p) => {
                const sp = r.species[p.taxonKey];
                return (
                  <tr key={p.taxonKey}>
                    <td>{isTaxon(p.taxonKey) ? <i>{p.name}</i> : p.name}</td><td>{sp?.vernacular ?? '—'}</td><td style={{ textAlign: 'left' }}>{USE_GROUP_LABELS[(sp?.useGroup ?? 'LENHA') as UseGroup]}</td>
                    <td>{f(p.volumeTotal, 2)}</td>{inv.stackingFactor ? <td>{f(p.volumeTotal === null ? null : p.volumeTotal * inv.stackingFactor, 2)}</td> : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      {x.threatened.length > 0 && (
        <>
          <H>Espécies ameaçadas</H>
          <ul>
            {x.threatened.map((t) => <li key={t.taxonKey}><i>{t.name}</i> — {t.threat ?? r.species[t.taxonKey]?.stateThreat} ({r.species[t.taxonKey]?.threatSource ?? 'lista oficial'}) — {t.n} indivíduos</li>)}
          </ul>
        </>
      )}
      {signer && (
        <div className="report-signature">
          <div className="report-signature-line" />
          <b>{signer.name}</b>
          <span>Responsável técnico{signer.crea ? ` — ${signer.crea}` : ''}</span>
        </div>
      )}
      <p className="report-foot">Gerado pelo SustSystem em {new Date(r.generatedAt).toLocaleString('pt-BR')} · {SAMPLING_METHOD_LABELS[inv.method]}</p>
    </div>
  );
}
