import { Alert, Anchor, Button, Divider, Group, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type { Area, Enterprise, ForestInventory, ForestInventoryDetail, Paginated } from '../api/types';
import { notifyError, notifySuccess } from '../components/notify';
import {
  equationIssues, FOREST_PURPOSE_LABELS, FOREST_PURPOSES, formatNumber, MEASURE_POINT_LABELS, plotArea, recommendedPlotArea, SAMPLING_METHOD_LABELS, samplingPreset, STATE_AGENCIES,
  VOLUME_MODEL_LABELS, VOLUME_MODELS, type ForestPurpose, type MeasurePoint, type PlotShape, type SamplingMethod, type VolumeEquation, type VolumeModelKind,
} from '../lib/shared';

export const UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO'];
export const BIOMES = ['Caatinga', 'Cerrado', 'Mata Atlântica', 'Amazônia', 'Pantanal', 'Pampa'];

export interface InventoryFormValues {
  title: string;
  purpose: ForestPurpose;
  method: SamplingMethod;
  plotShape: PlotShape;
  plotDimA: number | string;
  plotDimB: number | string;
  totalArea: number | string;
  areaId: string | null;
  measurePoint: MeasurePoint;
  measuresCircumference: boolean;
  minDiameter: number | string;
  confidence: number | string;
  targetError: number | string;
  state: string | null;
  biome: string | null;
  vegetationType: string;
  notes: string;
}

export const formValues = (i?: ForestInventory | null): InventoryFormValues => ({
  title: i?.title ?? '',
  purpose: i?.purpose ?? 'SUPPRESSION',
  method: i?.method ?? 'RANDOM',
  plotShape: i?.plotShape ?? 'RECTANGLE',
  plotDimA: i?.plotDimA ?? 20,
  plotDimB: i?.plotDimB ?? 20,
  totalArea: i?.totalArea ?? '',
  areaId: i?.areaId ?? null,
  measurePoint: i?.measurePoint ?? 'DAP',
  measuresCircumference: i?.measuresCircumference ?? true,
  minDiameter: i?.minDiameter ?? 5,
  confidence: i?.confidence ?? samplingPreset(i?.purpose ?? 'SUPPRESSION', i?.state).confidence,
  targetError: i?.targetError ?? samplingPreset(i?.purpose ?? 'SUPPRESSION', i?.state).targetError,
  state: i?.state ?? null,
  biome: i?.biome ?? null,
  vegetationType: i?.vegetationType ?? '',
  notes: i?.notes ?? '',
});

const decimal = { decimalSeparator: ',', thousandSeparator: '.' } as const;

/** Campos de amostragem, comuns à criação e às configurações. */
export function SamplingFields({ v, set, enterpriseId }: { v: InventoryFormValues; set: <K extends keyof InventoryFormValues>(k: K, val: InventoryFormValues[K]) => void; enterpriseId: string | null }) {
  const areasQ = useQuery({ queryKey: ['areas', enterpriseId], queryFn: () => api.get<Area[]>(`/enterprises/${enterpriseId}/areas`), enabled: !!enterpriseId });
  const area = plotArea(v.plotShape, Number(v.plotDimA) || 0, v.plotShape === 'CIRCLE' ? null : Number(v.plotDimB) || 0);
  const point = v.measurePoint === 'DAP' ? 'CAP' : 'CNB';
  const preset = samplingPreset(v.purpose, v.state);
  const plotRange = recommendedPlotArea(v.state, v.biome);
  // Trocar a UF reaplica o critério do estado, desde que o usuário não tenha ajustado os valores à mão.
  const prevState = useRef(v.state);
  useEffect(() => {
    const before = samplingPreset(v.purpose, prevState.current);
    prevState.current = v.state;
    if (v.targetError === before.targetError && v.confidence === before.confidence) {
      set('targetError', preset.targetError);
      set('confidence', preset.confidence);
    }
  }, [v.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = Number(v.totalArea) > 0 && area > 0 ? (Number(v.totalArea) * 10_000) / area : null;
  return (
    <Stack gap="sm">
      <Select label="Finalidade" data={FOREST_PURPOSES.map((p) => ({ value: p, label: FOREST_PURPOSE_LABELS[p] }))} value={v.purpose} allowDeselect={false}
        onChange={(p) => { const next = (p ?? 'SUPPRESSION') as ForestPurpose; set('purpose', next); const np = samplingPreset(next, v.state); set('targetError', np.targetError); set('confidence', np.confidence); }} />
      <Text fz="xs" c="dimmed" mt={-6}>
        {preset.source}.{' '}
        {preset.generic
          ? `Sem norma estadual cadastrada${v.state ? ` para ${v.state}` : ''}: confira o termo de referência ${v.state && STATE_AGENCIES[v.state] ? `da ${STATE_AGENCIES[v.state]}` : 'do órgão ambiental'}.`
          : 'Ajuste se o termo de referência do órgão pedir outro valor.'}
      </Text>
      <SimpleGrid cols={{ base: 1, sm: 3 }}>
        <Select label="Método" data={(['RANDOM', 'SYSTEMATIC', 'CENSUS'] as const).map((m) => ({ value: m, label: SAMPLING_METHOD_LABELS[m] }))} value={v.method} allowDeselect={false} onChange={(m) => set('method', (m ?? 'RANDOM') as SamplingMethod)} />
        <NumberInput label="Erro máximo admitido (%)" min={1} max={50} {...decimal} decimalScale={1} value={v.targetError} onChange={(x) => set('targetError', x)} disabled={v.method === 'CENSUS'} />
        <Select label="Probabilidade" data={['80', '90', '95', '99'].map((c) => ({ value: c, label: `${c}%` }))} value={String(v.confidence)} allowDeselect={false} onChange={(c) => set('confidence', Number(c ?? 90))} disabled={v.method === 'CENSUS'} />
      </SimpleGrid>
      {v.method !== 'CENSUS' && (
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <div>
            <Text fz="sm" fw={500} mb={4}>Parcela</Text>
            <SegmentedControl fullWidth data={[{ value: 'RECTANGLE', label: 'Retangular' }, { value: 'CIRCLE', label: 'Circular' }]} value={v.plotShape} onChange={(s) => set('plotShape', s as PlotShape)} />
          </div>
          {v.plotShape === 'RECTANGLE' ? (
            <Group grow gap="xs" align="flex-end">
              <NumberInput label="Largura (m)" min={1} {...decimal} decimalScale={2} value={v.plotDimA} onChange={(x) => set('plotDimA', x)} />
              <NumberInput label="Comprimento (m)" min={1} {...decimal} decimalScale={2} value={v.plotDimB} onChange={(x) => set('plotDimB', x)} />
            </Group>
          ) : (
            <NumberInput label="Raio (m)" min={1} {...decimal} decimalScale={2} value={v.plotDimA} onChange={(x) => set('plotDimA', x)} />
          )}
          <Stack gap={2} justify="flex-end">
            <Text fz="sm">Área da parcela: <b>{formatNumber(area, area % 1 ? 1 : 0)} m²</b></Text>
            {plotRange && (area < plotRange.min || area > plotRange.max) && <Text fz="xs" c="orange">{plotRange.source}</Text>}
          </Stack>
        </SimpleGrid>
      )}
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        <Select
          label="Área da população no mapa" placeholder={enterpriseId ? 'Informar a área manualmente' : 'Escolha o empreendimento'} clearable disabled={!enterpriseId}
          data={(areasQ.data ?? []).map((a) => ({ value: a.id, label: `${a.name} · ${formatNumber(a.currentVersion.areaM2 / 10_000, 2)} ha` }))}
          value={v.areaId}
          onChange={(id) => { set('areaId', id); const a = areasQ.data?.find((x) => x.id === id); if (a) set('totalArea', Math.round((a.currentVersion.areaM2 / 10_000) * 10_000) / 10_000); }}
        />
        <NumberInput label="Área da população (ha)" description={n ? `≈ ${formatNumber(n, 0)} parcelas possíveis` : 'Área de supressão ou de manejo'} min={0} {...decimal} decimalScale={4} value={v.totalArea} onChange={(x) => set('totalArea', x)} />
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, sm: 3 }}>
        <Select label="Ponto de medição" data={(['DAP', 'DNB'] as const).map((m) => ({ value: m, label: MEASURE_POINT_LABELS[m] }))} value={v.measurePoint} allowDeselect={false}
          onChange={(m) => set('measurePoint', (m ?? 'DAP') as MeasurePoint)} />
        <Stack gap={4}>
          <Text fz="sm" fw={500}>Em campo, medir</Text>
          <SegmentedControl fullWidth data={[{ value: 'c', label: `Circunferência (${point})` }, { value: 'd', label: `Diâmetro (${v.measurePoint})` }]} value={v.measuresCircumference ? 'c' : 'd'} onChange={(x) => set('measuresCircumference', x === 'c')} />
        </Stack>
        <NumberInput label={`${v.measurePoint} mínimo (cm)`} description={Number(v.minDiameter) > 0 ? `= ${point} ≥ ${formatNumber(Number(v.minDiameter) * Math.PI, 1)} cm` : 'Inclui todas as árvores'} min={0} {...decimal} decimalScale={2} value={v.minDiameter} onChange={(x) => set('minDiameter', x)} />
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, sm: 3 }}>
        <Select label="UF" description="Prioriza espécies que ocorrem no estado" data={UFS} value={v.state} onChange={(s) => set('state', s)} searchable clearable />
        <Select label="Bioma" data={BIOMES} value={v.biome} onChange={(b) => set('biome', b)} clearable />
        <TextInput label="Fitofisionomia" placeholder="Ex.: Caatinga arbórea" maxLength={120} value={v.vegetationType} onChange={(e) => set('vegetationType', e.currentTarget.value)} />
      </SimpleGrid>
    </Stack>
  );
}

export const payload = (v: InventoryFormValues) => ({
  title: v.title.trim(),
  purpose: v.purpose,
  method: v.method,
  plotShape: v.plotShape,
  plotDimA: Number(v.plotDimA),
  plotDimB: v.plotShape === 'CIRCLE' ? null : Number(v.plotDimB),
  totalArea: Number(v.totalArea) || 0,
  areaId: v.areaId,
  measurePoint: v.measurePoint,
  measuresCircumference: v.measuresCircumference,
  minDiameter: Number(v.minDiameter) || 0,
  confidence: Number(v.confidence),
  targetError: Number(v.targetError),
  state: v.state,
  biome: v.biome,
  vegetationType: v.vegetationType.trim() || null,
  notes: v.notes.trim() || null,
});

/** Novo inventário: empreendimento, finalidade (preset normativo) e desenho da amostragem. */
export function NewInventoryModal({ opened, onClose, onCreated, enterpriseId: fixedEnterprise }: { opened: boolean; onClose: () => void; onCreated: (i: ForestInventoryDetail) => void; enterpriseId?: string }) {
  const queryClient = useQueryClient();
  const [v, setV] = useState(formValues());
  const [enterpriseId, setEnterpriseId] = useState<string | null>(fixedEnterprise ?? null);
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search, 300);
  const set = <K extends keyof InventoryFormValues>(k: K, val: InventoryFormValues[K]) => setV((x) => ({ ...x, [k]: val }));
  const enterprisesQ = useQuery({
    queryKey: ['enterprises', 'pick', debounced],
    queryFn: () => api.get<Paginated<Enterprise>>('/enterprises', { search: debounced || undefined, pageSize: 30 }),
    enabled: opened && !fixedEnterprise,
  });
  useEffect(() => { if (opened) { setV(formValues()); setEnterpriseId(fixedEnterprise ?? null); } }, [opened, fixedEnterprise]);
  const ent = enterprisesQ.data?.items.find((e) => e.id === enterpriseId);
  useEffect(() => { if (ent?.state && !v.state) set('state', ent.state); }, [ent?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useMutation({
    mutationFn: () => api.post<ForestInventoryDetail>('/forest/inventories', { ...payload(v), enterpriseId }),
    onSuccess: (inv) => { queryClient.invalidateQueries({ queryKey: ['forest'] }); notifySuccess('Inventário criado'); onCreated(inv); },
    onError: (e) => notifyError(e),
  });
  const valid = enterpriseId && v.title.trim().length >= 3 && Number(v.plotDimA) > 0;
  return (
    <Modal opened={opened} onClose={onClose} title="Novo inventário florestal" size="xl">
      <form onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(); }}>
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            {!fixedEnterprise && (
              <Select label="Empreendimento" required searchable data={(enterprisesQ.data?.items ?? []).map((e) => ({ value: e.id, label: e.name }))} value={enterpriseId}
                onChange={(id) => { setEnterpriseId(id); set('areaId', null); }} searchValue={search} onSearchChange={setSearch} nothingFoundMessage="Nenhum empreendimento" />
            )}
            <TextInput label="Título" required data-autofocus maxLength={160} placeholder="Ex.: Supressão — Gleba A" value={v.title} onChange={(e) => set('title', e.currentTarget.value)} />
          </SimpleGrid>
          <SamplingFields v={v} set={set} enterpriseId={enterpriseId} />
          <Text fz="xs" c="dimmed">A equação de volume, a densidade da madeira e o fator de empilhamento são definidos depois, em Configurações.</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Cancelar</Button>
            <Button type="submit" loading={save.isPending} disabled={!valid}>Criar inventário</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

/** Equação de volume com coeficientes e fonte (obrigatória). */
export function EquationEditor({ value, onChange }: { value: VolumeEquation | null; onChange: (eq: VolumeEquation | null) => void }) {
  const eq: VolumeEquation = value ?? { kind: 'FORM_FACTOR' };
  const upd = (patch: Partial<VolumeEquation>) => onChange({ ...eq, ...patch });
  const coef = (k: 'f' | 'b0' | 'b1' | 'b2', label: string) => (
    <NumberInput label={label} {...decimal} decimalScale={8} value={eq[k] ?? ''} onChange={(x) => upd({ [k]: x === '' ? undefined : Number(x) })} />
  );
  const issues = value ? equationIssues(value) : ['Sem equação: a estatística será feita sobre a área basal'];
  return (
    <Stack gap="sm">
      <Select label="Modelo" data={VOLUME_MODELS.map((m) => ({ value: m, label: VOLUME_MODEL_LABELS[m] }))} value={eq.kind} allowDeselect={false}
        onChange={(k) => onChange({ kind: (k ?? 'FORM_FACTOR') as VolumeModelKind, source: eq.source, log: eq.log })} />
      <SimpleGrid cols={{ base: 2, sm: 4 }}>
        {eq.kind === 'FORM_FACTOR' ? coef('f', 'Fator de forma (f)') : (
          <>
            {coef('b0', 'b0')}
            {coef('b1', 'b1')}
            {eq.kind === 'SCHUMACHER_HALL' && coef('b2', 'b2')}
            {eq.kind !== 'SPURR_LINEAR' && (
              <Select label="Logaritmo" data={[{ value: 'e', label: 'Natural (ln)' }, { value: '10', label: 'Decimal (log₁₀)' }]} value={eq.log ?? 'e'} allowDeselect={false} onChange={(l) => upd({ log: (l ?? 'e') as 'e' | '10' })} />
            )}
          </>
        )}
      </SimpleGrid>
      <Textarea label="Fonte da equação" required autosize minRows={2} maxLength={500} placeholder="Autor (ano), título, periódico — ou a norma/termo de referência do órgão que a define"
        value={eq.source ?? ''} onChange={(e) => upd({ source: e.currentTarget.value })} />
      <Text fz="xs" c="dimmed">Unidades: D em cm, H em m, V em m³ por fuste. Árvores com vários fustes somam o volume de cada fuste com a altura da árvore.</Text>
      {issues.length > 0 && <Alert color="orange" variant="light" icon={<IconAlertTriangle size={16} />} p="xs">{issues.join(' · ')}</Alert>}
      {value && <Anchor fz="xs" onClick={() => onChange(null)}>Remover equação</Anchor>}
      <Divider />
    </Stack>
  );
}
