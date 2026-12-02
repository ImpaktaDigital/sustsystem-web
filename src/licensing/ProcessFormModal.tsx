import { Button, Checkbox, Group, Modal, Select, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { Enterprise, Paginated, ProcessDetail } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { notifyError, notifySuccess } from '../components/notify';
import { PROCESS_STATUS_LABELS, PROCESS_STATUSES, type ProcessStatus } from '../lib/shared';
import { useAgencyOptions, useLicenseTypes, useTeamOptions } from './options';

interface Props {
  opened: boolean;
  onClose: () => void;
  process?: ProcessDetail | null;
  /** Empreendimento fixo (abertura pela tela do empreendimento). */
  enterpriseId?: string;
  onSaved?: (p: ProcessDetail) => void;
}

const day = (v?: string | null) => (v ? v.slice(0, 10) : '');

export function ProcessFormModal({ opened, onClose, process, enterpriseId, onSaved }: Props) {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const editing = !!process;
  const [form, setForm] = useState(empty());
  const [copyStages, setCopyStages] = useState(true);
  const [entSearch, setEntSearch] = useState('');
  const set = <K extends keyof ReturnType<typeof empty>>(k: K, v: ReturnType<typeof empty>[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!opened) return;
    setCopyStages(true);
    setForm(process ? {
      enterpriseId: process.enterpriseId, licenseTypeId: process.licenseTypeId, agencyId: process.agencyId, title: process.title,
      processNumber: process.processNumber ?? '', status: process.status, openedAt: day(process.openedAt), filedAt: day(process.filedAt),
      deadline: day(process.deadline), responsibleUserId: process.responsibleUserId, description: process.description ?? '',
    } : { ...empty(), enterpriseId: enterpriseId ?? null });
  }, [opened, process, enterpriseId]);

  const { agencies, options: agencyOptions } = useAgencyOptions(opened);
  const { types, options: typeOptions } = useLicenseTypes(opened);
  const team = useTeamOptions(opened);
  const enterprisesQ = useQuery({
    queryKey: ['enterprises', 'pick-process', entSearch],
    queryFn: () => api.get<Paginated<Enterprise & { client: { name: string; tradeName: string | null } }>>('/enterprises', { search: entSearch || undefined, status: 'ACTIVE', pageSize: 30 }),
    enabled: opened && !editing && !enterpriseId,
  });
  const fixedEnterpriseQ = useQuery({
    queryKey: ['enterprise', enterpriseId],
    queryFn: () => api.get<Enterprise>(`/enterprises/${enterpriseId}`),
    enabled: opened && !!enterpriseId && !editing,
  });

  // Sugere o órgão estadual da UF do empreendimento
  const pickEnterprise = (id: string | null) => {
    const ent = enterprisesQ.data?.items.find((e) => e.id === id) ?? (fixedEnterpriseQ.data?.id === id ? fixedEnterpriseQ.data : undefined);
    const stateAgency = ent?.state ? agencies.find((a) => a.sphere === 'STATE' && a.state === ent.state) : undefined;
    setForm((f) => ({ ...f, enterpriseId: id, agencyId: f.agencyId ?? stateAgency?.id ?? null }));
  };
  useEffect(() => {
    if (opened && !editing && enterpriseId && fixedEnterpriseQ.data && agencies.length) pickEnterprise(enterpriseId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, editing, enterpriseId, fixedEnterpriseQ.data, agencies.length]);

  const type = types.find((t) => t.id === form.licenseTypeId);

  const save = useMutation({
    mutationFn: () => {
      const common = {
        agencyId: form.agencyId, processNumber: form.processNumber.trim() || null, openedAt: form.openedAt || null,
        filedAt: form.filedAt || null, deadline: form.deadline || null, responsibleUserId: form.responsibleUserId,
        description: form.description.trim() || null,
      };
      if (process) {
        return api.patch<ProcessDetail>(`/processes/${process.id}`, {
          ...common, title: form.title.trim(), licenseTypeId: form.licenseTypeId, status: form.status,
        });
      }
      return api.post<ProcessDetail>('/processes', {
        ...Object.fromEntries(Object.entries(common).filter(([, v]) => v !== null)),
        enterpriseId: form.enterpriseId, licenseTypeId: form.licenseTypeId ?? undefined, title: form.title.trim() || undefined,
        status: form.status, copyStages,
      });
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['processes'] });
      queryClient.invalidateQueries({ queryKey: ['enterprise'] });
      queryClient.invalidateQueries({ queryKey: ['audit', 'process'] });
      notifySuccess(process ? 'Processo atualizado' : 'Processo aberto');
      onSaved?.(saved);
      onClose();
    },
    onError: (e) => notifyError(e),
  });

  const valid = !!form.enterpriseId && (!!form.licenseTypeId || form.title.trim().length >= 2) && (!editing || form.title.trim().length >= 2);

  return (
    <Modal opened={opened} onClose={onClose} title={process ? 'Editar processo' : 'Novo processo de licenciamento'} size="lg">
      <Stack>
        {!editing && !enterpriseId && (
          <Select
            label="Empreendimento" withAsterisk searchable data-autofocus
            data={(enterprisesQ.data?.items ?? []).map((e) => ({ value: e.id, label: `${e.name} — ${e.client?.tradeName || e.client?.name || ''}` }))}
            value={form.enterpriseId} onChange={pickEnterprise} searchValue={entSearch} onSearchChange={setEntSearch}
            filter={({ options }) => options} nothingFoundMessage={enterprisesQ.isFetching ? 'Buscando…' : 'Nenhum empreendimento encontrado'}
          />
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Select
            label="Tipo de licença / ato" searchable clearable data={typeOptions}
            value={form.licenseTypeId} onChange={(v) => set('licenseTypeId', v)}
            description={!editing && type ? `${type.stageTemplate.length} etapas no roteiro padrão` : undefined}
          />
          <Select label="Órgão" searchable clearable data={agencyOptions} value={form.agencyId} onChange={(v) => set('agencyId', v)} />
          <TextInput
            label="Título" withAsterisk={editing || !form.licenseTypeId} maxLength={200}
            placeholder={type ? `${type.acronym} — (nome do empreendimento)` : 'Ex.: Regularização da captação'}
            value={form.title} onChange={(e) => set('title', e.currentTarget.value)}
          />
          <TextInput label="Número do processo no órgão" maxLength={80} value={form.processNumber} onChange={(e) => set('processNumber', e.currentTarget.value)} />
          <Select
            label="Situação" allowDeselect={false}
            data={PROCESS_STATUSES.map((s) => ({ value: s, label: PROCESS_STATUS_LABELS[s] }))}
            value={form.status} onChange={(v) => set('status', (v ?? 'PREPARING') as ProcessStatus)}
          />
          {can('users.read') && <Select label="Responsável" searchable clearable data={team} value={form.responsibleUserId} onChange={(v) => set('responsibleUserId', v)} />}
          <TextInput type="date" label="Abertura" description={editing ? undefined : 'Vazio = hoje'} value={form.openedAt} onChange={(e) => set('openedAt', e.currentTarget.value)} />
          <TextInput type="date" label="Protocolo no órgão" value={form.filedAt} onChange={(e) => set('filedAt', e.currentTarget.value)} />
          <TextInput type="date" label="Prazo para concluir" description="Meta interna ou prazo legal" value={form.deadline} onChange={(e) => set('deadline', e.currentTarget.value)} />
        </SimpleGrid>
        <Textarea label="Observações" autosize minRows={2} maxLength={4000} value={form.description} onChange={(e) => set('description', e.currentTarget.value)} />
        {!editing && type && type.stageTemplate.length > 0 && (
          <Checkbox
            checked={copyStages} onChange={(e) => setCopyStages(e.currentTarget.checked)}
            label={`Criar as etapas do roteiro padrão de ${type.acronym}`}
            description={<Text fz="xs" c="dimmed" lineClamp={2}>{type.stageTemplate.join(' → ')}</Text>}
          />
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!valid}>{process ? 'Salvar' : 'Abrir processo'}</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function empty() {
  return {
    enterpriseId: null as string | null, licenseTypeId: null as string | null, agencyId: null as string | null, title: '', processNumber: '',
    status: 'PREPARING' as ProcessStatus, openedAt: '', filedAt: '', deadline: '', responsibleUserId: null as string | null, description: '',
  };
}
