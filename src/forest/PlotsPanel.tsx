import { ActionIcon, Alert, Badge, Button, Card, Checkbox, FileButton, Group, Modal, NumberInput, ScrollArea, SegmentedControl, SimpleGrid, Stack, Table, Text, Textarea, TextInput, Tooltip } from '@mantine/core';
import { IconAlertTriangle, IconFileImport, IconMapPin, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api/client';
import type { ForestInventoryDetail, ForestPlot, ForestTree } from '../api/types';
import { notifyError, notifySuccess } from '../components/notify';
import { MapView } from '../map/MapView';
import { capToD, equivalentDiameter, formatNumber, round, treeWarnings, type TreeCondition } from '../lib/shared';
import { SpeciesPicker, ThreatBadge, type SpeciesValue } from './species';
import { Paged } from '../components/ListPager';

const decimal = { decimalSeparator: ',', thousandSeparator: '.' } as const;

/** "45+30,5 + 12" → [45, 30.5, 12]. */
export function parseStems(text: string): number[] {
  return text.split('+').map((s) => Number(s.trim().replace(',', '.'))).filter((n) => Number.isFinite(n) && n > 0);
}

const fmtStems = (ds: number[], circ: boolean) => ds.map((d) => formatNumber(circ ? d * Math.PI : d, 1)).join(' + ');

/** Parcelas no mapa e na lista; árvores da parcela escolhida com lançamento rápido; importação de planilha. */
export function PlotsPanel({ inv, canCollect }: { inv: ForestInventoryDetail; canCollect: boolean }) {
  const queryClient = useQueryClient();
  const census = inv.method === 'CENSUS';
  const [plotId, setPlotId] = useState<string | null>(inv.plots[0]?.id ?? null);
  const [editingPlot, setEditingPlot] = useState<ForestPlot | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const locked = !!inv.archivedAt;
  const editable = canCollect && !locked;
  const plot = inv.plots.find((p) => p.id === plotId) ?? null;
  useEffect(() => { if (!plot && inv.plots[0]) setPlotId(inv.plots[0].id); }, [inv.plots, plot]);

  const treesQ = useQuery({ queryKey: ['forest', 'trees', inv.id], queryFn: () => api.get<ForestTree[]>(`/forest/inventories/${inv.id}/trees`) });
  const plotTrees = useMemo(() => (treesQ.data ?? []).filter((t) => t.plotId === plotId), [treesQ.data, plotId]);

  const removePlot = useMutation({
    mutationFn: (id: string) => api.delete(`/forest/inventories/${inv.id}/plots/${id}`),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['forest'] }); notifySuccess('Parcela excluída'); },
    onError: (e) => notifyError(e),
  });

  const points = inv.plots.filter((p) => p.geometry?.type === 'Point').map((p) => {
    const [longitude, latitude] = (p.geometry as { coordinates: [number, number] }).coordinates;
    return { id: p.id, longitude, latitude, title: `Parcela ${p.code}`, subtitle: `${p.treeCount} árvores${p.accuracy ? ` · GPS ±${formatNumber(p.accuracy, 0)} m` : ''}` };
  });
  const polygons = inv.population ? [{ id: 'pop', geometry: inv.population.geometry, color: '#2f9e44' }] : undefined;

  return (
    <Stack gap="md">
      {(points.length > 0 || polygons) && (
        <Card withBorder padding={0}>
          <MapView height={320} points={points} polygons={polygons} initialBasemap="satellite" onPointClick={(p) => setPlotId(p.id)} />
        </Card>
      )}
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="md">
        <Card withBorder padding="sm">
          <Group justify="space-between" mb="xs">
            <Text fw={700} fz="sm">{census ? 'Setores do censo' : 'Parcelas'} ({inv.plots.length})</Text>
            {editable && (
              <Group gap={4}>
                <Tooltip label="Importar planilha de campo"><ActionIcon variant="subtle" onClick={() => setImporting(true)} aria-label="Importar planilha"><IconFileImport size={18} /></ActionIcon></Tooltip>
                <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} onClick={() => setEditingPlot('new')}>Parcela</Button>
              </Group>
            )}
          </Group>
          {!inv.plots.length ? (
            <Text fz="sm" c="dimmed">Nenhuma parcela. Lance pelo app de campo (com GPS), crie aqui ou importe uma planilha.</Text>
          ) : (
            <Paged items={inv.plots} noun={['parcela', 'parcelas']}>{(rows) => (
            <ScrollArea.Autosize mah={460}>
              <Stack gap={4}>
                {rows.map((p) => (
                  <Group key={p.id} className="plot-row" data-active={p.id === plotId || undefined} onClick={() => setPlotId(p.id)} justify="space-between" wrap="nowrap">
                    <div style={{ minWidth: 0 }}>
                      <Group gap={6}>
                        <Text fw={600} fz="sm">{p.code}</Text>
                        {p.geometry && <IconMapPin size={14} color="var(--mantine-color-dimmed)" aria-label="Com coordenada" />}
                      </Group>
                      <Text fz="xs" c="dimmed">{formatNumber(p.area, 0)} m² · {p.treeCount} árvores{p.collectedBy ? ` · ${p.collectedBy.name}` : ''}</Text>
                    </div>
                    {editable && (
                      <Group gap={0} wrap="nowrap">
                        <ActionIcon variant="subtle" size="sm" onClick={(e) => { e.stopPropagation(); setEditingPlot(p); }} aria-label={`Editar parcela ${p.code}`}><IconPencil size={15} /></ActionIcon>
                        <ActionIcon variant="subtle" color="red" size="sm" aria-label={`Excluir parcela ${p.code}`}
                          onClick={(e) => { e.stopPropagation(); if (confirm(`Excluir a parcela ${p.code} e as ${p.treeCount} árvores dela?`)) removePlot.mutate(p.id); }}><IconTrash size={15} /></ActionIcon>
                      </Group>
                    )}
                  </Group>
                ))}
              </Stack>
            </ScrollArea.Autosize>
            )}</Paged>
          )}
        </Card>
        <Card withBorder padding="sm" style={{ gridColumn: 'span 2' }} className="trees-card">
          {plot ? (
            <TreesOfPlot inv={inv} plot={plot} trees={plotTrees} editable={editable} loading={treesQ.isLoading} />
          ) : (
            <Text fz="sm" c="dimmed">Escolha uma parcela para ver e lançar as árvores.</Text>
          )}
        </Card>
      </SimpleGrid>
      <PlotModal inv={inv} plot={editingPlot} onClose={() => setEditingPlot(null)} onSaved={(id) => setPlotId(id)} />
      <ImportModal inv={inv} opened={importing} onClose={() => setImporting(false)} />
    </Stack>
  );
}

function PlotModal({ inv, plot, onClose, onSaved }: { inv: ForestInventoryDetail; plot: ForestPlot | 'new' | null; onClose: () => void; onSaved: (id: string) => void }) {
  const queryClient = useQueryClient();
  const isNew = plot === 'new';
  const current = plot && plot !== 'new' ? plot : null;
  const nextCode = () => {
    const nums = inv.plots.map((p) => Number(p.code.replace(/\D/g, ''))).filter((n) => Number.isFinite(n));
    return `P${String((nums.length ? Math.max(...nums) : 0) + 1).padStart(2, '0')}`;
  };
  const [code, setCode] = useState('');
  const [area, setArea] = useState<number | string>(inv.plotArea);
  const [lat, setLat] = useState<number | string>('');
  const [lng, setLng] = useState<number | string>('');
  const [stratum, setStratum] = useState('');
  const [notes, setNotes] = useState('');
  useEffect(() => {
    if (!plot) return;
    const coords = current?.geometry?.type === 'Point' ? current.geometry.coordinates : null;
    setCode(current?.code ?? nextCode());
    setArea(current?.area ?? inv.plotArea);
    setLat(coords ? coords[1] : '');
    setLng(coords ? coords[0] : '');
    setStratum(current?.stratum ?? '');
    setNotes(current?.notes ?? '');
  }, [plot]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasCoord = lat !== '' && lng !== '';
  const save = useMutation({
    mutationFn: () => {
      const id = current?.id ?? crypto.randomUUID();
      return api.put<ForestInventoryDetail>(`/forest/inventories/${inv.id}/plots/${id}`, {
        id, code: code.trim(), area: Number(area),
        geometry: hasCoord ? { type: 'Point', coordinates: [Number(lng), Number(lat)] } : current?.geometry?.type === 'Polygon' ? current.geometry : null,
        stratum: stratum.trim() || null, notes: notes.trim() || null,
      }).then(() => id);
    },
    onSuccess: (id) => { queryClient.invalidateQueries({ queryKey: ['forest'] }); notifySuccess(isNew ? 'Parcela criada' : 'Parcela salva'); onSaved(id); onClose(); },
    onError: (e) => notifyError(e),
  });
  const coordOk = !hasCoord || (Math.abs(Number(lat)) <= 34 && Math.abs(Number(lng)) <= 75);
  return (
    <Modal opened={!!plot} onClose={onClose} title={isNew ? 'Nova parcela' : `Parcela ${current?.code}`}>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Stack gap="sm">
          <SimpleGrid cols={2}>
            <TextInput label="Código" required maxLength={20} value={code} onChange={(e) => setCode(e.currentTarget.value)} data-autofocus />
            <NumberInput label="Área (m²)" required min={1} {...decimal} decimalScale={2} value={area} onChange={setArea} description={Number(area) !== inv.plotArea ? `Padrão do inventário: ${formatNumber(inv.plotArea, 0)} m²` : undefined} />
          </SimpleGrid>
          <SimpleGrid cols={2}>
            <NumberInput label="Latitude" placeholder="-12,345678" {...decimal} thousandSeparator={undefined} decimalScale={7} value={lat} onChange={setLat} />
            <NumberInput label="Longitude" placeholder="-38,765432" {...decimal} thousandSeparator={undefined} decimalScale={7} value={lng} onChange={setLng} />
          </SimpleGrid>
          {!coordOk && <Text fz="xs" c="red">Coordenada fora do Brasil — confira latitude e longitude (graus decimais, SIRGAS 2000).</Text>}
          <TextInput label="Estrato" placeholder="Opcional" maxLength={60} value={stratum} onChange={(e) => setStratum(e.currentTarget.value)} />
          <Textarea label="Observações" autosize minRows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Cancelar</Button>
            <Button type="submit" loading={save.isPending} disabled={!code.trim() || !(Number(area) > 0) || !coordOk}>Salvar</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

interface Draft { id: string | null; number: number | string; species: SpeciesValue | null; stems: string; height: number | string; condition: TreeCondition; notes: string }

function TreesOfPlot({ inv, plot, trees, editable, loading }: { inv: ForestInventoryDetail; plot: ForestPlot; trees: ForestTree[]; editable: boolean; loading: boolean }) {
  const queryClient = useQueryClient();
  const circ = inv.measuresCircumference;
  const unit = circ ? (inv.measurePoint === 'DAP' ? 'CAP' : 'CNB') : inv.measurePoint;
  const nextNumber = () => (trees.length ? Math.max(...trees.map((t) => t.number)) + 1 : 1);
  const blank = (): Draft => ({ id: null, number: nextNumber(), species: null, stems: '', height: '', condition: 'ALIVE', notes: '' });
  const [draft, setDraft] = useState<Draft>(blank);
  const [speciesKey, setSpeciesKey] = useState(0);
  const stemsRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setDraft(blank()); }, [plot.id, trees.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const diameters = parseStems(draft.stems).map((v) => round(circ ? capToD(v) : v, 2));
  const warnings = diameters.length ? treeWarnings({ plotId: plot.id, taxonKey: null, taxonName: '', diameters, height: Number(draft.height) || null, condition: draft.condition }, { minDiameter: inv.minDiameter }) : [];

  const save = useMutation({
    mutationFn: () => {
      const id = draft.id ?? crypto.randomUUID();
      const s = draft.species;
      return api.put<ForestTree>(`/forest/inventories/${inv.id}/plots/${plot.id}/trees/${id}`, {
        id, number: Number(draft.number), diameters, height: Number(draft.height) > 0 ? Number(draft.height) : null, condition: draft.condition,
        taxonId: s?.taxonId ?? null, morphoName: s && !s.taxonId ? s.morphoName ?? s.name : null, vernacularName: s?.vernacularName ?? null,
        notes: draft.notes.trim() || null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['forest'] });
      const keep = draft.species;
      setDraft({ ...blank(), number: draft.id ? nextNumber() : Number(draft.number) + 1, species: draft.id ? null : keep });
      setSpeciesKey((k) => k + 1);
      stemsRef.current?.focus();
    },
    onError: (e) => notifyError(e),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/forest/inventories/${inv.id}/trees/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['forest'] }),
    onError: (e) => notifyError(e),
  });
  const edit = (t: ForestTree) => {
    setDraft({
      id: t.id, number: t.number, stems: t.diameters.map((d) => String(round(circ ? d * Math.PI : d, 1)).replace('.', ',')).join(' + '),
      species: t.taxon ? { taxonId: t.taxon.id, name: t.taxon.canonicalName, vernacularName: t.vernacularName } : t.morphoName ? { taxonId: null, name: t.morphoName, morphoName: t.morphoName, vernacularName: t.vernacularName } : null,
      height: t.height ?? '', condition: t.condition, notes: t.notes ?? '',
    });
    setSpeciesKey((k) => k + 1);
  };
  const valid = Number(draft.number) >= 1 && diameters.length > 0 && (draft.condition === 'DEAD' || !!draft.species);

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <div>
          <Text fw={700} fz="sm">Árvores da parcela {plot.code}</Text>
          <Text fz="xs" c="dimmed">{unit} em cm{circ ? ' (convertido para diâmetro no cálculo)' : ''}; vários fustes com "+", ex.: 32 + 18. Mínimo de inclusão: {inv.measurePoint} {formatNumber(inv.minDiameter, 1)} cm.</Text>
        </div>
        <Badge variant="light">{trees.length}</Badge>
      </Group>
      {editable && (
        <form onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(); }} className="tree-entry">
          <Group gap="xs" align="flex-end" wrap="wrap">
            <NumberInput label="Nº" w={70} min={1} allowDecimal={false} value={draft.number} onChange={(n) => setDraft({ ...draft, number: n })} />
            <div style={{ flex: '1 1 220px', minWidth: 200 }}>
              <SpeciesPicker key={speciesKey} label="Espécie" value={draft.species} onChange={(s) => setDraft({ ...draft, species: s })} state={inv.state} />
            </div>
            <TextInput ref={stemsRef} label={`${unit} (cm)`} w={140} placeholder="32 + 18" value={draft.stems} onChange={(e) => setDraft({ ...draft, stems: e.currentTarget.value })} inputMode="decimal" />
            <NumberInput label="Altura (m)" w={100} min={0} max={120} {...decimal} decimalScale={1} value={draft.height} onChange={(h) => setDraft({ ...draft, height: h })} />
            <SegmentedControl size="sm" value={draft.condition} onChange={(c) => setDraft({ ...draft, condition: c as TreeCondition })} data={[{ value: 'ALIVE', label: 'Viva' }, { value: 'DEAD', label: 'Morta' }]} />
            <Button type="submit" loading={save.isPending} disabled={!valid}>{draft.id ? 'Salvar' : 'Lançar'}</Button>
            {draft.id && <Button variant="default" onClick={() => { setDraft(blank()); setSpeciesKey((k) => k + 1); }}>Cancelar</Button>}
          </Group>
          {diameters.length > 0 && (
            <Text fz="xs" c="dimmed" mt={4}>
              {diameters.length > 1 ? `${diameters.length} fustes → diâmetro equivalente ${formatNumber(equivalentDiameter(diameters), 1)} cm` : circ ? `Diâmetro ${formatNumber(diameters[0], 1)} cm` : ''}
            </Text>
          )}
          {warnings.map((w) => <Text key={w} fz="xs" c="orange"><IconAlertTriangle size={12} style={{ verticalAlign: -1 }} /> {w}</Text>)}
        </form>
      )}
      {loading ? <Text fz="sm" c="dimmed">Carregando…</Text> : !trees.length ? (
        <Text fz="sm" c="dimmed">Nenhuma árvore nesta parcela.</Text>
      ) : (
        <Paged items={trees} noun={['árvore', 'árvores']} resetOn={[plot.id]}>{(rows) => (
        <ScrollArea.Autosize mah={420}>
          <Table fz="sm" striped highlightOnHover stickyHeader>
            <Table.Thead>
              <Table.Tr><Table.Th>Nº</Table.Th><Table.Th>Espécie</Table.Th><Table.Th ta="right">{unit} (cm)</Table.Th><Table.Th ta="right">H (m)</Table.Th><Table.Th /></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((t) => {
                const below = Math.max(...t.diameters) < inv.minDiameter;
                return (
                  <Table.Tr key={t.id} data-muted={below || undefined}>
                    <Table.Td>{t.number}</Table.Td>
                    <Table.Td>
                      {t.condition === 'DEAD' ? <Text fz="sm" c="dimmed">Morta</Text> : t.taxon ? (
                        <Group gap={6} wrap="nowrap">
                          <Text fz="sm" fs="italic">{t.taxon.canonicalName}</Text>
                          <ThreatBadge threat={t.taxon.threat} stateThreat={inv.state ? t.taxon.stateThreats?.[inv.state] : null} state={inv.state} source={t.taxon.threatSource} />
                        </Group>
                      ) : <Text fz="sm">{t.morphoName ?? t.vernacularName ?? 'Indeterminada'} <Text span fz="xs" c="dimmed">(morfoespécie)</Text></Text>}
                      {t.vernacularName && t.taxon && <Text fz="xs" c="dimmed">{t.vernacularName}</Text>}
                    </Table.Td>
                    <Table.Td ta="right">{fmtStems(t.diameters, circ)}{below && <Text fz="xs" c="dimmed">abaixo do mínimo</Text>}</Table.Td>
                    <Table.Td ta="right">{t.height ? formatNumber(t.height, 1) : '—'}</Table.Td>
                    <Table.Td w={70}>
                      {editable && (
                        <Group gap={0} wrap="nowrap">
                          <ActionIcon variant="subtle" size="sm" onClick={() => edit(t)} aria-label={`Editar árvore ${t.number}`}><IconPencil size={15} /></ActionIcon>
                          <ActionIcon variant="subtle" color="red" size="sm" onClick={() => { if (confirm(`Excluir a árvore nº ${t.number}?`)) remove.mutate(t.id); }} aria-label={`Excluir árvore ${t.number}`}><IconTrash size={15} /></ActionIcon>
                        </Group>
                      )}
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </ScrollArea.Autosize>
        )}</Paged>
      )}
    </Stack>
  );
}

const CSV_EXAMPLE = 'parcela;numero;especie;cap;altura;condicao\nP01;1;Cenostigma pyramidale;32+18;6,5;viva\nP01;2;jurema-preta;25;5;viva\nP01;3;;20;4;morta';

function ImportModal({ inv, opened, onClose }: { inv: ForestInventoryDetail; opened: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [csv, setCsv] = useState('');
  const [replace, setReplace] = useState(false);
  const [result, setResult] = useState<{ trees: number; plotsCreated: number; unresolvedNames: string[]; errors: string[] } | null>(null);
  useEffect(() => { if (opened) { setCsv(''); setResult(null); setReplace(false); } }, [opened]);
  const run = useMutation({
    mutationFn: () => api.post<{ trees: number; plotsCreated: number; unresolvedNames: string[]; errors: string[] }>(`/forest/inventories/${inv.id}/import`, { csv, replace }),
    onSuccess: (r) => { setResult(r); queryClient.invalidateQueries({ queryKey: ['forest'] }); if (!r.errors.length) notifySuccess(`${r.trees} árvores importadas`); },
    onError: (e) => notifyError(e),
  });
  const unit = inv.measuresCircumference ? (inv.measurePoint === 'DAP' ? 'cap' : 'cnb') : inv.measurePoint.toLowerCase();
  return (
    <Modal opened={opened} onClose={onClose} title="Importar planilha de campo" size="lg">
      <Stack gap="sm">
        <Text fz="sm">
          Cole o conteúdo ou escolha um arquivo CSV (separado por ; ou ,) com cabeçalho. Colunas: <b>parcela</b>, <b>numero</b>, <b>especie</b> (científico, popular ou morfoespécie),
          <b> {unit}</b> (cm, vários fustes com "+"), <b>altura</b> (m), <b>condicao</b> (viva/morta) e <b>observacoes</b>. Parcelas que não existem são criadas.
        </Text>
        <Group>
          <FileButton accept=".csv,.txt,text/csv" onChange={(f) => f?.text().then(setCsv)}>
            {(props) => <Button variant="light" size="xs" {...props}>Escolher arquivo</Button>}
          </FileButton>
          <Button variant="subtle" size="xs" onClick={() => setCsv(CSV_EXAMPLE.replace('cap', unit))}>Ver exemplo</Button>
        </Group>
        <Textarea autosize minRows={6} maxRows={14} value={csv} onChange={(e) => setCsv(e.currentTarget.value)} styles={{ input: { fontFamily: 'monospace', fontSize: 12 } }} placeholder={CSV_EXAMPLE.replace('cap', unit)} />
        <Checkbox label="Substituir as árvores das parcelas que estão no arquivo" checked={replace} onChange={(e) => setReplace(e.currentTarget.checked)} />
        {result && (
          <Alert color={result.errors.length ? 'orange' : 'green'} icon={result.errors.length ? <IconAlertTriangle size={18} /> : undefined}>
            <Text fz="sm">{result.trees} árvores importadas{result.plotsCreated ? `, ${result.plotsCreated} parcelas criadas` : ''}.</Text>
            {result.unresolvedNames.length > 0 && <Text fz="xs" mt={4}>Lançadas como morfoespécie (não encontradas no catálogo): {result.unresolvedNames.slice(0, 15).join(', ')}{result.unresolvedNames.length > 15 ? '…' : ''}</Text>}
            {result.errors.slice(0, 10).map((e) => <Text key={e} fz="xs">{e}</Text>)}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Fechar</Button>
          <Button onClick={() => run.mutate()} loading={run.isPending} disabled={!csv.trim()}>Importar</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
