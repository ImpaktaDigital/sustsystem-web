import { Alert, Anchor, Button, Checkbox, Group, Modal, NumberInput, Select, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { LicenseDetail, LicenseItem, Paginated } from '../api/types';
import { formatDay } from '../documents/ui';
import { addMonths, DEFAULT_RENEWAL_NOTICE_DAYS, isOpenProcess, renewalDueDate, type ProcessStatus } from '../lib/shared';
import { notifyError, notifySuccess } from '../components/notify';
import { useAgencyOptions, useLicenseTypes } from './options';

interface Props {
  opened: boolean;
  onClose: () => void;
  license?: LicenseDetail | null;
  enterpriseId: string;
  /** Licença emitida em um processo: tipo e órgão vêm dele. */
  process?: { id: string; status: ProcessStatus; licenseTypeId: string | null; agencyId: string | null } | null;
  onSaved?: (l: LicenseDetail) => void;
}

const day = (v?: string | null) => (v ? v.slice(0, 10) : '');

export function LicenseFormModal({ opened, onClose, license, enterpriseId, process, onSaved }: Props) {
  const queryClient = useQueryClient();
  const editing = !!license;
  const [form, setForm] = useState(empty());
  const set = <K extends keyof ReturnType<typeof empty>>(k: K, v: ReturnType<typeof empty>[K]) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!opened) return;
    setForm(license ? {
      ...empty(), licenseTypeId: license.licenseTypeId, agencyId: license.agencyId, number: license.number, issuedAt: day(license.issuedAt),
      expiresAt: day(license.expiresAt), renewalNoticeDays: license.renewalNoticeDays ?? '', notes: license.notes ?? '',
      status: license.status === 'REVOKED' ? 'REVOKED' : 'ACTIVE',
    } : { ...empty(), licenseTypeId: process?.licenseTypeId ?? null, agencyId: process?.agencyId ?? null, completeProcess: !!process && isOpenProcess(process.status) });
  }, [opened, license, process]);

  const { options: agencyOptions } = useAgencyOptions(opened);
  const { types, options: typeOptions } = useLicenseTypes(opened);
  const type = types.find((t) => t.id === form.licenseTypeId);
  // Licenças vigentes do empreendimento (candidatas a serem substituídas por esta)
  const activeQ = useQuery({
    queryKey: ['licenses', 'active', enterpriseId],
    queryFn: () => api.get<Paginated<LicenseItem>>('/licenses', { enterpriseId, pageSize: 100 }),
    enabled: opened && !editing,
  });
  const replaceable = (activeQ.data?.items ?? []).filter((l) => l.status === 'ACTIVE');

  const notice = form.renewalNoticeDays === '' ? type?.renewalNoticeDays ?? DEFAULT_RENEWAL_NOTICE_DAYS : form.renewalNoticeDays;
  const renewal = renewalDueDate(form.expiresAt || null, notice);
  const suggested = form.issuedAt && type?.defaultValidityMonths ? addMonths(form.issuedAt, type.defaultValidityMonths) : null;

  const save = useMutation({
    mutationFn: () => {
      const common = {
        licenseTypeId: form.licenseTypeId, agencyId: form.agencyId, number: form.number.trim(),
        issuedAt: form.issuedAt || null, expiresAt: form.expiresAt || null,
        renewalNoticeDays: form.renewalNoticeDays === '' ? null : form.renewalNoticeDays, notes: form.notes.trim() || null,
      };
      if (license) return api.patch<LicenseDetail>(`/licenses/${license.id}`, { ...common, status: license.status === 'SUPERSEDED' ? undefined : form.status });
      return api.post<LicenseDetail>('/licenses', {
        ...Object.fromEntries(Object.entries(common).filter(([, v]) => v !== null)),
        ...(process ? { processId: process.id, licenseTypeId: form.licenseTypeId, agencyId: form.agencyId } : { enterpriseId }),
        supersedesLicenseId: form.supersedesLicenseId ?? undefined, completeProcess: form.completeProcess || undefined,
      });
    },
    onSuccess: (saved) => {
      for (const key of ['licenses', 'processes', 'enterprise', 'audit']) queryClient.invalidateQueries({ queryKey: [key] });
      notifySuccess(license ? 'Licença atualizada' : 'Licença registrada');
      onSaved?.(saved);
      onClose();
    },
    onError: (e) => notifyError(e),
  });

  const datesOk = !form.issuedAt || !form.expiresAt || form.expiresAt >= form.issuedAt;

  return (
    <Modal opened={opened} onClose={onClose} title={license ? 'Editar licença' : 'Registrar licença emitida'} size="lg">
      <Stack>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label="Número" withAsterisk data-autofocus placeholder="Ex.: LO 1234/2026" maxLength={80} value={form.number} onChange={(e) => set('number', e.currentTarget.value)} />
          <Select label="Tipo" searchable clearable data={typeOptions} value={form.licenseTypeId} onChange={(v) => set('licenseTypeId', v)} />
          <Select label="Órgão emissor" searchable clearable data={agencyOptions} value={form.agencyId} onChange={(v) => set('agencyId', v)} />
          <TextInput type="date" label="Emissão" value={form.issuedAt} onChange={(e) => set('issuedAt', e.currentTarget.value)} />
          <TextInput
            type="date" label="Validade" value={form.expiresAt} onChange={(e) => set('expiresAt', e.currentTarget.value)}
            error={!datesOk ? 'Validade anterior à emissão' : undefined}
            description={suggested && suggested !== form.expiresAt
              ? <Anchor component="button" type="button" fz="xs" onClick={() => set('expiresAt', suggested)}>Usar {formatDay(suggested)} ({type!.defaultValidityMonths! / 12} anos, típico de {type!.acronym})</Anchor>
              : undefined}
          />
          <NumberInput
            label="Antecedência para renovar (dias)" min={0} max={3650} allowDecimal={false}
            placeholder={`${type?.renewalNoticeDays ?? DEFAULT_RENEWAL_NOTICE_DAYS} (padrão)`}
            value={form.renewalNoticeDays} onChange={(v) => set('renewalNoticeDays', v === '' ? '' : Number(v))}
            description={renewal ? `Requerer a renovação até ${formatDay(renewal)}` : 'Informe a validade para calcular'}
          />
          {editing && license!.status !== 'SUPERSEDED' && (
            <Select
              label="Situação" allowDeselect={false}
              data={[{ value: 'ACTIVE', label: 'Vigente' }, { value: 'REVOKED', label: 'Cancelada / cassada / suspensa' }]}
              value={form.status} onChange={(v) => set('status', (v ?? 'ACTIVE') as 'ACTIVE' | 'REVOKED')}
            />
          )}
        </SimpleGrid>
        {!editing && replaceable.length > 0 && (
          <Select
            label="Esta licença renova / substitui" clearable
            description="A licença escolhida passa a constar como substituída"
            data={replaceable.map((l) => ({ value: l.id, label: `${l.number}${l.licenseType ? ` (${l.licenseType.acronym})` : ''}${l.expiresAt ? ` — validade ${formatDay(l.expiresAt)}` : ''}` }))}
            value={form.supersedesLicenseId} onChange={(v) => set('supersedesLicenseId', v)}
          />
        )}
        <Textarea label="Observações" autosize minRows={2} maxLength={4000} placeholder="Ex.: principais condicionantes, restrições" value={form.notes} onChange={(e) => set('notes', e.currentTarget.value)} />
        {!editing && process && isOpenProcess(process.status) && (
          <Checkbox label="Concluir o processo (deferido)" checked={form.completeProcess} onChange={(e) => set('completeProcess', e.currentTarget.checked)} />
        )}
        {editing && license!.status === 'SUPERSEDED' && (
          <Alert color="gray" variant="light"><Text fz="sm">Licença substituída por {license!.supersededBy?.number} (renovação).</Text></Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!form.number.trim() || !datesOk}>Salvar</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function empty() {
  return {
    licenseTypeId: null as string | null, agencyId: null as string | null, number: '', issuedAt: '', expiresAt: '',
    renewalNoticeDays: '' as number | '', notes: '', status: 'ACTIVE' as 'ACTIVE' | 'REVOKED',
    supersedesLicenseId: null as string | null, completeProcess: false,
  };
}
