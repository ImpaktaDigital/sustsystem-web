import { Button, Card, Group, NumberInput, Select, SimpleGrid, Stack, Text, Textarea, TextInput, Title } from '@mantine/core';
import { IconArchive, IconArchiveOff, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { ForestInventoryDetail, Member, Paginated, ProcessItem } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { notifyError, notifySuccess } from '../components/notify';
import { INVENTORY_STATUS_LABELS, INVENTORY_STATUSES, type InventoryStatus, type VolumeEquation } from '../lib/shared';
import { EquationEditor, formValues, payload, SamplingFields, type InventoryFormValues } from './InventoryForm';

const decimal = { decimalSeparator: ',', thousandSeparator: '.' } as const;

/** Configurações do inventário: desenho amostral, equação de volume, conversões, responsável e situação. */
export function SettingsPanel({ inv }: { inv: ForestInventoryDetail }) {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [v, setV] = useState<InventoryFormValues>(() => formValues(inv));
  const [equation, setEquation] = useState<VolumeEquation | null>(inv.volumeEquation);
  const [woodDensity, setWoodDensity] = useState<number | string>(inv.woodDensity ?? '');
  const [stackingFactor, setStackingFactor] = useState<number | string>(inv.stackingFactor ?? '');
  const [classWidth, setClassWidth] = useState<number | string>(inv.classWidth);
  const [status, setStatus] = useState<InventoryStatus>(inv.status);
  const [responsibleId, setResponsibleId] = useState<string | null>(inv.responsible?.id ?? null);
  const [processId, setProcessId] = useState<string | null>(inv.processId);
  useEffect(() => {
    setV(formValues(inv)); setEquation(inv.volumeEquation); setWoodDensity(inv.woodDensity ?? ''); setStackingFactor(inv.stackingFactor ?? '');
    setClassWidth(inv.classWidth); setStatus(inv.status); setResponsibleId(inv.responsible?.id ?? null); setProcessId(inv.processId);
  }, [inv]);
  const set = <K extends keyof InventoryFormValues>(k: K, val: InventoryFormValues[K]) => setV((x) => ({ ...x, [k]: val }));
  const teamQ = useQuery({ queryKey: ['users', 'team'], queryFn: () => api.get<Paginated<Member>>('/users', { status: 'ACTIVE', pageSize: 100 }), enabled: can('users.read') });
  const processesQ = useQuery({ queryKey: ['processes', 'enterprise', inv.enterpriseId], queryFn: () => api.get<Paginated<ProcessItem>>('/processes', { enterpriseId: inv.enterpriseId, pageSize: 100 }), enabled: can('processes.read') });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['forest'] });
  const save = useMutation({
    mutationFn: () => api.patch(`/forest/inventories/${inv.id}`, {
      ...payload(v), volumeEquation: equation, status, responsibleId, processId,
      woodDensity: woodDensity === '' ? null : Number(woodDensity), stackingFactor: stackingFactor === '' ? null : Number(stackingFactor), classWidth: Number(classWidth) || 5,
    }),
    onSuccess: () => { invalidate(); notifySuccess('Configurações salvas'); },
    onError: (e) => notifyError(e),
  });
  const archive = useMutation({
    mutationFn: () => api.post(`/forest/inventories/${inv.id}/${inv.archivedAt ? 'restore' : 'archive'}`),
    onSuccess: () => { invalidate(); notifySuccess(inv.archivedAt ? 'Inventário restaurado' : 'Inventário arquivado'); },
    onError: (e) => notifyError(e),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/forest/inventories/${inv.id}`),
    onSuccess: () => { invalidate(); notifySuccess('Inventário excluído'); navigate('/inventarios'); },
    onError: (e) => notifyError(e),
  });
  const locked = !!inv.archivedAt;
  const responsibleOptions = teamQ.data?.items.map((m) => ({ value: m.id, label: m.crea ? `${m.name} · ${m.crea}` : m.name })) ?? (inv.responsible ? [{ value: inv.responsible.id, label: inv.responsible.name }] : []);
  const processOptions = processesQ.data?.items.map((p) => ({ value: p.id, label: p.processNumber ? `${p.processNumber} · ${p.title}` : p.title })) ?? (inv.process ? [{ value: inv.process.id, label: inv.process.title }] : []);

  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <fieldset disabled={locked} style={{ border: 0, padding: 0, margin: 0 }}>
        <Stack gap="md" maw={980}>
          <Card withBorder padding="md">
            <Title order={5} mb="sm">Identificação</Title>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput label="Título" required maxLength={160} value={v.title} onChange={(e) => set('title', e.currentTarget.value)} />
              <Select label="Situação" data={INVENTORY_STATUSES.map((s) => ({ value: s, label: INVENTORY_STATUS_LABELS[s] }))} value={status} allowDeselect={false} onChange={(s) => setStatus((s ?? 'PLANNING') as InventoryStatus)} />
              <Select label="Responsável técnico" data={responsibleOptions} value={responsibleId} onChange={setResponsibleId} clearable searchable description="Recebe o aviso quando o app sincroniza parcelas" />
              <Select label="Processo vinculado" data={processOptions} value={processId} onChange={setProcessId} clearable searchable placeholder="Opcional" />
            </SimpleGrid>
          </Card>
          <Card withBorder padding="md">
            <Title order={5} mb="sm">Amostragem</Title>
            <SamplingFields v={v} set={set} enterpriseId={inv.enterpriseId} />
          </Card>
          <Card withBorder padding="md">
            <Title order={5} mb={4}>Equação de volume</Title>
            <Text fz="xs" c="dimmed" mb="sm">Os órgãos exigem a equação com a literatura citada. Use a do termo de referência ou uma ajustada para a fitofisionomia da região.</Text>
            <EquationEditor value={equation} onChange={setEquation} />
            <SimpleGrid cols={{ base: 1, sm: 3 }}>
              <NumberInput label="Densidade básica (g/cm³)" description="Habilita biomassa e carbono (Chave et al., 2014)" min={0.1} max={1.5} {...decimal} decimalScale={3} value={woodDensity} onChange={setWoodDensity} />
              <NumberInput label="Fator de empilhamento (st/m³)" description="Converte o volume sólido em estéreo" min={0.5} max={10} {...decimal} decimalScale={3} value={stackingFactor} onChange={setStackingFactor} />
              <NumberInput label="Amplitude de classe (cm)" description="Distribuição diamétrica" min={1} max={50} {...decimal} decimalScale={1} value={classWidth} onChange={setClassWidth} />
            </SimpleGrid>
          </Card>
          <Card withBorder padding="md">
            <Textarea label="Observações" autosize minRows={2} maxLength={4000} value={v.notes} onChange={(e) => set('notes', e.currentTarget.value)} />
          </Card>
          <Group justify="flex-end">
            <Button type="submit" loading={save.isPending} disabled={v.title.trim().length < 3}>Salvar configurações</Button>
          </Group>
        </Stack>
      </fieldset>
      <Card withBorder padding="md" mt="lg" maw={980}>
        <Group justify="space-between">
          <div>
            <Text fw={600} fz="sm">{locked ? 'Inventário arquivado' : 'Arquivar inventário'}</Text>
            <Text fz="xs" c="dimmed">{locked ? 'Restaure para voltar a editar e receber dados do app.' : 'Sai das listas e do app de campo; os dados ficam guardados.'}</Text>
          </div>
          <Group gap="xs">
            <Button variant="default" leftSection={locked ? <IconArchiveOff size={16} /> : <IconArchive size={16} />} loading={archive.isPending} onClick={() => archive.mutate()}>{locked ? 'Restaurar' : 'Arquivar'}</Button>
            <Button color="red" variant="light" leftSection={<IconTrash size={16} />} loading={remove.isPending}
              onClick={() => { if (confirm(`Excluir o inventário "${inv.title}" com todas as parcelas e árvores? Não dá para desfazer.`)) remove.mutate(); }}>Excluir</Button>
          </Group>
        </Group>
      </Card>
    </form>
  );
}
