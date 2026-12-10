import { Alert, Badge, Button, Card, Group, List, ScrollArea, Select, SimpleGrid, Stack, Table, Text, ThemeIcon } from '@mantine/core';
import { IconAlertTriangle, IconCheck, IconDownload, IconX } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { api } from '../api/client';
import type { InventoryResultsResponse } from '../api/types';
import { notifyError } from '../components/notify';
import { formatNumber, USE_GROUP_LABELS, USE_GROUPS, type PhytoRow, type UseGroup } from '../lib/shared';
import { DiameterChart, IviChart } from './charts';
import { ThreatBadge } from './species';
import { Paged } from '../components/ListPager';

type R = InventoryResultsResponse;
const f = (v: number | null | undefined, d = 2) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : formatNumber(v, d));
export const isTaxon = (key: string) => /^t\d+$/.test(key);

function Tile({ label, value, unit, hint }: { label: string; value: string; unit?: string; hint?: ReactNode }) {
  return (
    <Card withBorder padding="sm">
      <Text fz="xs" c="dimmed" tt="uppercase" fw={600}>{label}</Text>
      <Text fz={26} fw={700} lh={1.2}>{value}{unit && <Text span fz="sm" c="dimmed" fw={500}> {unit}</Text>}</Text>
      {hint && <Text fz="xs" c="dimmed" mt={2}>{hint}</Text>}
    </Card>
  );
}

const variableLabel = (r: R) => (r.results.samplingVariable === 'volume' ? { name: 'volume', unit: 'm³/ha' } : { name: 'área basal', unit: 'm²/ha' });

/** Situação da amostragem: erro obtido × admitido e parcelas que faltam. */
export function SamplingVerdict({ r }: { r: R }) {
  const s = r.results.sampling;
  const inv = r.inventory;
  if (inv.method === 'CENSUS') return <Alert color="blue">Censo (inventário 100%): todas as árvores da área são medidas, sem erro de amostragem.</Alert>;
  if (!s) return <Alert color="gray">A estatística aparece a partir de 2 parcelas medidas.</Alert>;
  const missing = s.requiredN !== null ? Math.max(0, s.requiredN - s.n) : null;
  return (
    <Alert color={s.meetsTarget ? 'green' : 'orange'} icon={s.meetsTarget ? <IconCheck size={18} /> : <IconAlertTriangle size={18} />}
      title={s.meetsTarget ? 'Suficiência amostral atingida' : 'Amostragem ainda insuficiente'}>
      <Text fz="sm">
        Erro de amostragem de <b>{f(s.relError, 1)}%</b> para {inv.confidence}% de probabilidade (admitido: {f(inv.targetError, 0)}%), com {s.n} parcelas,
        calculado sobre o {variableLabel(r).name}.
        {!s.meetsTarget && missing !== null && <> Pela variação encontrada (CV {f(s.cv, 1)}%), são necessárias cerca de <b>{s.requiredN} parcelas</b> — faltam {missing}.</>}
      </Text>
    </Alert>
  );
}

export function SummaryPanel({ r }: { r: R }) {
  const { results: x, inventory: inv } = r;
  const vol = x.totals.volume;
  return (
    <Stack gap="md">
      {x.equationIssues.length > 0 && (
        <Alert color="orange" icon={<IconAlertTriangle size={18} />} title="Volume não calculado">
          {x.equationIssues.join(' ')} Defina a equação de volume com a fonte em Configurações. Enquanto isso, a estatística usa a área basal.
        </Alert>
      )}
      {x.volumeMissing > 0 && !x.equationIssues.length && (
        <Alert color="orange" icon={<IconAlertTriangle size={18} />} title="Volume incompleto">
          {x.volumeMissing} árvore{x.volumeMissing > 1 ? 's' : ''} sem altura: sem ela não há volume, então o volume total fica em branco e a estatística usa a área basal.
          Veja quais em Conferência de campo e informe a altura (ou ajuste em Parcelas e árvores).
        </Alert>
      )}
      <SamplingVerdict r={r} />
      <SimpleGrid cols={{ base: 2, md: 4 }}>
        <Tile label="Volume total" value={f(vol, 1)} unit="m³" hint={x.perHa.volume !== null ? `${f(x.perHa.volume, 2)} m³/ha${x.totals.stere !== null ? ` · ${f(x.totals.stere, 1)} st` : ''}` : x.equationIssues.length ? 'Sem equação de volume' : `${x.volumeMissing} árvore${x.volumeMissing > 1 ? 's' : ''} sem altura`} />
        <Tile label="Densidade" value={f(x.perHa.n, 0)} unit="árv./ha" hint={x.totals.n !== null ? `≈ ${f(x.totals.n, 0)} árvores na área` : undefined} />
        <Tile label="Área basal" value={f(x.perHa.g, 2)} unit="m²/ha" hint={`DAP médio ${f(x.dendrometry.meanD, 1)} cm${x.dendrometry.meanH !== null ? ` · H média ${f(x.dendrometry.meanH, 1)} m` : ''}`} />
        <Tile label="Riqueza" value={String(x.diversity.species)} unit="espécies" hint={`${x.diversity.families} famílias · H' ${f(x.diversity.shannon, 2)}${x.diversity.pielou !== null ? ` · J ${f(x.diversity.pielou, 2)}` : ''}`} />
      </SimpleGrid>
      {x.perHa.biomass !== null && (
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <Tile label="Biomassa" value={f(x.totals.biomass, 1)} unit="t" hint={`${f(x.perHa.biomass, 2)} t/ha`} />
          <Tile label="Carbono" value={f(x.totals.carbon, 1)} unit="t C" hint="Fração de carbono 0,47 (IPCC)" />
          <Tile label="CO₂ equivalente" value={f(x.totals.co2, 1)} unit="t CO₂e" />
        </SimpleGrid>
      )}
      <Text fz="xs" c="dimmed">
        {x.plots.length} parcelas · {f(x.sampledArea, 4)} ha amostrados de {f(inv.totalArea, 2)} ha · {x.treeCount} árvores no cálculo
        {x.excludedCount > 0 && ` (${x.excludedCount} abaixo do diâmetro mínimo)`}.
      </Text>
      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Card withBorder padding="sm">
          <Text fw={700} fz="sm" mb={6}>Espécies ameaçadas ({x.threatened.length})</Text>
          {!x.threatened.length ? <Text fz="sm" c="dimmed">Nenhuma espécie das listas nacional ou estadual de {inv.state ?? 'UF não definida'}.</Text> : (
            <Stack gap={6}>
              {x.threatened.map((t) => {
                const sp = r.species[t.taxonKey];
                return (
                  <Group key={t.taxonKey} gap={8} wrap="nowrap" justify="space-between">
                    <div style={{ minWidth: 0 }}>
                      <Text fz="sm" fs="italic" truncate>{t.name}</Text>
                      <Text fz="xs" c="dimmed">{t.n} árvores · {sp?.threatSource ?? ''}</Text>
                    </div>
                    <ThreatBadge threat={t.threat} state={inv.state} stateThreat={sp?.stateThreat} source={sp?.threatSource} size="sm" />
                  </Group>
                );
              })}
              <Text fz="xs" c="dimmed">A supressão de espécies ameaçadas depende de autorização específica e, em geral, de medidas compensatórias.</Text>
            </Stack>
          )}
        </Card>
        <Card withBorder padding="sm">
          <Text fw={700} fz="sm" mb={6}>Conferência de campo ({x.warnings.length})</Text>
          {!x.warnings.length ? <Text fz="sm" c="dimmed">Nenhum valor fora do comum.</Text> : (
            <ScrollArea.Autosize mah={220}>
              <List size="sm" spacing={2}>
                {x.warnings.map((w, i) => <List.Item key={i}><b>{w.plotCode}{w.number ? ` · nº ${w.number}` : ''}</b>: {w.message}</List.Item>)}
              </List>
            </ScrollArea.Autosize>
          )}
        </Card>
      </SimpleGrid>
    </Stack>
  );
}

export function ChartsPanel({ r }: { r: R }) {
  return (
    <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
      <Card withBorder padding="md"><DiameterChart classes={r.results.classes} unit={r.inventory.measurePoint} /></Card>
      <Card withBorder padding="md"><IviChart rows={r.results.phyto} /></Card>
    </SimpleGrid>
  );
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : typeof v === 'number' ? String(Math.round(v * 10_000) / 10_000).replace('.', ',') : String(v);
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function downloadCsv(name: string, rows: unknown[][]) {
  const blob = new Blob(['﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Fitossociologia + relação de produtos por espécie (grupo de uso editável). */
export function SpeciesPanel({ r, canWrite }: { r: R; canWrite: boolean }) {
  const queryClient = useQueryClient();
  const inv = r.inventory;
  const rows = r.results.phyto;
  const setGroup = useMutation({
    mutationFn: ({ key, group }: { key: string; group: UseGroup }) => api.patch(`/forest/inventories/${inv.id}`, { useGroups: { ...inv.useGroups, [key]: group } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['forest'] }),
    onError: (e) => notifyError(e),
  });
  const exportCsv = () => downloadCsv(`fitossociologia-${inv.title.replace(/\W+/g, '-').toLowerCase()}.csv`, [
    ['Espécie', 'Autor', 'Família', 'Nome popular', 'Ameaça', 'Grupo de uso', 'N', 'Parcelas', 'DA (ind/ha)', 'DR (%)', 'FA (%)', 'FR (%)', 'DoA (m²/ha)', 'DoR (%)', 'IVC', 'IVI', 'Volume (m³/ha)', 'Volume total (m³)'],
    ...rows.map((x) => {
      const sp = r.species[x.taxonKey];
      return [x.name, sp?.author ?? '', x.family ?? '', sp?.vernacular ?? '', x.threat ?? sp?.stateThreat ?? '', x.dead ? '' : USE_GROUP_LABELS[sp?.useGroup ?? 'LENHA'], x.n, x.plots, x.da, x.dr, x.fa, x.fr, x.doa, x.dor, x.ivc, x.ivi, x.volumeHa, x.volumeTotal];
    }),
  ]);
  const products = r.products ? Object.entries(r.products).filter(([, p]) => p.volume > 0 || p.species > 0) : [];
  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Text fz="sm" c="dimmed">Parâmetros fitossociológicos (Mueller-Dombois & Ellenberg). IVI = DR + FR + DoR (soma 300). Mortas aparecem como um grupo à parte.</Text>
        <Button size="xs" variant="light" leftSection={<IconDownload size={14} />} onClick={exportCsv} disabled={!rows.length}>Exportar CSV</Button>
      </Group>
      <Paged items={rows} noun={['espécie', 'espécies']}>{(pageRows) => (
      <ScrollArea>
        <Table fz="xs" striped highlightOnHover withTableBorder miw={1100}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Espécie</Table.Th><Table.Th>Família</Table.Th><Table.Th>Uso</Table.Th>
              {['N', 'DA', 'DR', 'FA', 'FR', 'DoA', 'DoR', 'IVC', 'IVI', 'V (m³)'].map((h) => <Table.Th key={h} ta="right">{h}</Table.Th>)}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {pageRows.map((x: PhytoRow) => {
              const sp = r.species[x.taxonKey];
              return (
                <Table.Tr key={x.taxonKey}>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap">
                      <Text fz="xs" fs={isTaxon(x.taxonKey) ? 'italic' : undefined}>{x.name}</Text>
                      <ThreatBadge threat={x.threat} state={inv.state} stateThreat={sp?.stateThreat} source={sp?.threatSource} />
                    </Group>
                    {sp?.vernacular && <Text fz={11} c="dimmed">{sp.vernacular}</Text>}
                  </Table.Td>
                  <Table.Td>{x.family ?? '—'}</Table.Td>
                  <Table.Td w={150}>
                    {x.dead ? <Text fz="xs" c="dimmed">Lenha</Text> : (
                      <Select size="xs" data={USE_GROUPS.map((g) => ({ value: g, label: USE_GROUP_LABELS[g] }))} value={sp?.useGroup ?? 'LENHA'} allowDeselect={false}
                        disabled={!canWrite || !!inv.archivedAt} onChange={(g) => g && setGroup.mutate({ key: x.taxonKey, group: g as UseGroup })} aria-label={`Grupo de uso de ${x.name}`} />
                    )}
                  </Table.Td>
                  <Table.Td ta="right">{x.n}</Table.Td>
                  <Table.Td ta="right">{f(x.da, 1)}</Table.Td>
                  <Table.Td ta="right">{f(x.dr, 2)}</Table.Td>
                  <Table.Td ta="right">{f(x.fa, 1)}</Table.Td>
                  <Table.Td ta="right">{f(x.fr, 2)}</Table.Td>
                  <Table.Td ta="right">{f(x.doa, 4)}</Table.Td>
                  <Table.Td ta="right">{f(x.dor, 2)}</Table.Td>
                  <Table.Td ta="right">{f(x.ivc, 2)}</Table.Td>
                  <Table.Td ta="right" fw={600}>{f(x.ivi, 2)}</Table.Td>
                  <Table.Td ta="right">{f(x.volumeTotal, 2)}</Table.Td>
                </Table.Tr>
              );
            })}
          </Table.Tbody>
        </Table>
      </ScrollArea>
      )}</Paged>
      {products.length > 0 && (
        <Card withBorder padding="sm" maw={520}>
          <Text fw={700} fz="sm" mb={6}>Produtos por grupo de uso</Text>
          <Table fz="sm">
            <Table.Thead><Table.Tr><Table.Th>Grupo</Table.Th><Table.Th ta="right">Espécies</Table.Th><Table.Th ta="right">Volume (m³)</Table.Th>{inv.stackingFactor ? <Table.Th ta="right">Estéreo (st)</Table.Th> : null}</Table.Tr></Table.Thead>
            <Table.Tbody>
              {products.map(([g, p]) => (
                <Table.Tr key={g}>
                  <Table.Td>{USE_GROUP_LABELS[g as UseGroup] ?? g}</Table.Td><Table.Td ta="right">{p.species}</Table.Td><Table.Td ta="right">{f(p.volume, 2)}</Table.Td>
                  {inv.stackingFactor ? <Table.Td ta="right">{f(p.volume * inv.stackingFactor, 2)}</Table.Td> : null}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
    </Stack>
  );
}

/** Quadro da estatística da amostragem (itens exigidos pelo INEMA e pela IN MMA 01/2009). */
export function StatsPanel({ r }: { r: R }) {
  const s = r.results.sampling;
  const inv = r.inventory;
  const u = variableLabel(r).unit;
  const tot = u.replace('/ha', '');
  const rows: Array<[string, string, string?]> = s ? [
    ['Variável', `${variableLabel(r).name} (${u})`],
    ['Número de parcelas (n)', String(s.n)],
    ['Parcelas possíveis na população (N)', s.populationUnits !== null ? f(s.populationUnits, 0) : '—', s.finite ? 'População finita: fator de correção (1 − n/N) aplicado' : 'População infinita (n/N ≤ 5%)'],
    ['Área da parcela', `${f(r.inventory.plotArea, 0)} m²`],
    ['Média', `${f(s.mean, 4)} ${u}`],
    ['Variância (s²)', f(s.variance, 4)],
    ['Desvio padrão (s)', `${f(s.sd, 4)} ${u}`],
    ['Coeficiente de variação (CV)', `${f(s.cv, 2)}%`],
    ['Erro padrão da média (sȳ)', `${f(s.stdError, 4)} ${u}`],
    [`t de Student (${100 - inv.confidence}%; ${s.n - 1} gl)`, f(s.t, 4)],
    ['Erro de amostragem absoluto', `${f(s.absError, 4)} ${u}`],
    ['Erro de amostragem relativo (E%)', `${f(s.relError, 2)}%`, `Admitido: ${f(inv.targetError, 0)}%`],
    [`Intervalo de confiança da média (${inv.confidence}%)`, `${f(s.ciLow, 4)} ≤ μ ≤ ${f(s.ciHigh, 4)} ${u}`],
    ['Total estimado na população', s.total !== null ? `${f(s.total, 2)} ${tot}` : '—'],
    [`Intervalo de confiança do total (${inv.confidence}%)`, s.totalLow !== null ? `${f(s.totalLow, 2)} ≤ X ≤ ${f(s.totalHigh, 2)} ${tot}` : '—'],
    ['Estimativa mínima confiável', s.minReliableTotal !== null ? `${f(s.minReliableTotal, 2)} ${tot}` : '—', 't unilateral'],
    ['Parcelas necessárias para o erro admitido', s.requiredN !== null ? String(s.requiredN) : '—'],
  ] : [];
  return (
    <Stack gap="md">
      <SamplingVerdict r={r} />
      {s && (
        <Card withBorder padding={0}>
          <Table fz="sm" striped>
            <Table.Tbody>
              {rows.map(([k, v, note]) => (
                <Table.Tr key={k}>
                  <Table.Td w="45%">{k}</Table.Td>
                  <Table.Td fw={600}>
                    {v}
                    {k.startsWith('Erro de amostragem relativo') && (
                      <ThemeIcon size={16} radius="xl" color={s.meetsTarget ? 'green' : 'orange'} ml={6} style={{ verticalAlign: -3 }}>{s.meetsTarget ? <IconCheck size={11} /> : <IconX size={11} />}</ThemeIcon>
                    )}
                    {note && <Text fz="xs" c="dimmed" fw={400}>{note}</Text>}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Card>
      )}
      {r.results.plots.length > 0 && (
        <Card withBorder padding="sm">
          <Text fw={700} fz="sm" mb={6}>Resultados por parcela</Text>
          <Paged items={r.results.plots} noun={['parcela', 'parcelas']}>{(rows) => (
          <ScrollArea.Autosize mah={360}>
            <Table fz="xs" striped stickyHeader>
              <Table.Thead><Table.Tr><Table.Th>Parcela</Table.Th><Table.Th ta="right">Área (m²)</Table.Th><Table.Th ta="right">Árvores</Table.Th><Table.Th ta="right">N/ha</Table.Th><Table.Th ta="right">G (m²/ha)</Table.Th><Table.Th ta="right">V (m³/ha)</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {rows.map((p) => (
                  <Table.Tr key={p.plotId}><Table.Td>{p.code}</Table.Td><Table.Td ta="right">{f(p.area, 0)}</Table.Td><Table.Td ta="right">{p.trees}</Table.Td><Table.Td ta="right">{f(p.nHa, 0)}</Table.Td><Table.Td ta="right">{f(p.gHa, 4)}</Table.Td><Table.Td ta="right">{f(p.volumeHa, 4)}</Table.Td></Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea.Autosize>
          )}</Paged>
        </Card>
      )}
      {inv.volumeEquation && (
        <Text fz="xs" c="dimmed">Equação de volume: {inv.volumeEquation.source}</Text>
      )}
      <Badge variant="light" color="gray" style={{ alignSelf: 'flex-start' }}>Calculado em {new Date(r.generatedAt).toLocaleString('pt-BR')}</Badge>
    </Stack>
  );
}
