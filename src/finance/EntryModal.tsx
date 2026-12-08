import { ActionIcon, Alert, Button, Group, Modal, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Switch, Table, Text, Textarea, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import type { Client, FinanceCategory, FinanceEntry, FinanceFlow, Paginated } from '../api/types';
import { notifyError, notifySuccess } from '../components/notify';
import { FINANCE_FLOW_HINTS, FINANCE_FLOW_LABELS, FINANCE_FLOWS, formatMoney, installmentSchedule, MAX_INSTALLMENTS, splitAmount, sumMoney } from '../lib/shared';
import { brDate, todayIso, useFinanceInvalidate } from './ui';

interface Props {
  opened: boolean;
  onClose: () => void;
  /** Edição (só dados do lançamento; parcelas são ajustadas no detalhe). */
  entry?: FinanceEntry | null;
  /** Natureza e vínculos fixos ao lançar a partir de uma aba, processo ou cliente. */
  flow?: FinanceFlow;
  defaults?: { clientId?: string; processId?: string };
  onSaved?: (entry: FinanceEntry) => void;
}

interface Row { dueDate: string; amount: number | string }

interface Form {
  flow: FinanceFlow;
  categoryId: string | null;
  description: string;
  clientId: string | null;
  processId: string | null;
  agencyId: string | null;
  counterparty: string;
  reference: string;
  notes: string;
  total: number | string;
  installments: number | string;
  firstDueDate: string;
  intervalMonths: number | string;
  custom: boolean;
  rows: Row[];
}

const empty = (flow: FinanceFlow): Form => ({
  flow, categoryId: null, description: '', clientId: null, processId: null, agencyId: null, counterparty: '', reference: '', notes: '',
  total: '', installments: 1, firstDueDate: todayIso(), intervalMonths: 1, custom: false, rows: [{ dueDate: todayIso(), amount: '' }],
});

/** Lançamento a receber, a pagar ou taxa/guia do cliente, com parcelamento (iguais ou datas e valores livres). */
export function EntryModal({ opened, onClose, entry, flow, defaults, onSaved }: Props) {
  const invalidate = useFinanceInvalidate();
  const editing = !!entry;
  const [form, setForm] = useState<Form>(() => empty(flow ?? 'RECEIVABLE'));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const [clientSearch, setClientSearch] = useState('');
  const [debouncedClient] = useDebouncedValue(clientSearch, 300);

  useEffect(() => {
    if (!opened) return;
    if (entry) {
      setForm({
        ...empty(entry.flow), categoryId: entry.categoryId, description: entry.description, clientId: entry.clientId, processId: entry.processId,
        agencyId: entry.agencyId, counterparty: entry.counterparty ?? '', reference: entry.reference ?? '', notes: entry.notes ?? '', total: entry.totalAmount,
      });
    } else {
      setForm({ ...empty(flow ?? 'RECEIVABLE'), clientId: defaults?.clientId ?? null, processId: defaults?.processId ?? null });
    }
    setClientSearch('');
  }, [opened, entry, flow, defaults?.clientId, defaults?.processId]);

  const categoriesQ = useQuery({ queryKey: ['finance', 'categories'], queryFn: () => api.get<FinanceCategory[]>('/finance/categories'), enabled: opened });
  const clientsQ = useQuery({
    queryKey: ['clients', 'pick', debouncedClient],
    queryFn: () => api.get<Paginated<Client>>('/clients', { search: debouncedClient || undefined, status: 'ACTIVE', pageSize: 30 }),
    enabled: opened && !defaults?.processId,
  });
  const processesQ = useQuery({
    queryKey: ['processes', 'pick', form.clientId],
    queryFn: () => api.get<Paginated<{ id: string; title: string; processNumber: string | null }>>('/processes', { clientId: form.clientId!, pageSize: 100 }),
    enabled: opened && !!form.clientId,
  });
  const agenciesQ = useQuery({
    queryKey: ['environmental-agencies', 'active'],
    queryFn: () => api.get<Array<{ id: string; acronym: string; name: string; status: string }>>('/environmental-agencies'),
    enabled: opened && form.flow !== 'RECEIVABLE',
  });

  const categories = (categoriesQ.data ?? []).filter((c) => c.flow === form.flow && (c.status === 'ACTIVE' || c.id === form.categoryId));
  const clientOptions = (clientsQ.data?.items ?? []).map((c) => ({ value: c.id, label: c.tradeName || c.name }));
  if (entry?.client && !clientOptions.some((o) => o.value === entry.client!.id)) clientOptions.push({ value: entry.client.id, label: entry.client.tradeName || entry.client.name });

  const schedule = useMemo(() => {
    if (editing) return [];
    if (form.custom) return form.rows.map((r) => ({ dueDate: r.dueDate, amount: Number(r.amount) || 0 })).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const n = Math.max(1, Math.min(MAX_INSTALLMENTS, Number(form.installments) || 1));
    const amounts = splitAmount(Number(form.total) || 0, n);
    return form.firstDueDate ? installmentSchedule(form.firstDueDate, n, Number(form.intervalMonths) || 1).map((dueDate, i) => ({ dueDate, amount: amounts[i] ?? 0 })) : [];
  }, [editing, form.custom, form.rows, form.installments, form.total, form.firstDueDate, form.intervalMonths]);
  const customSum = sumMoney(form.rows.map((r) => Number(r.amount) || 0));
  const total = form.custom ? customSum : Number(form.total) || 0;
  const needsClient = form.flow !== 'PAYABLE';

  const save = useMutation({
    mutationFn: () => {
      const header = {
        categoryId: form.categoryId, description: form.description.trim(), counterparty: form.counterparty.trim() || null,
        reference: form.reference.trim() || null, notes: form.notes.trim() || null,
        clientId: form.clientId, processId: form.processId, agencyId: form.agencyId,
      };
      if (editing) return api.patch<FinanceEntry>(`/finance/entries/${entry!.id}`, header);
      return api.post<FinanceEntry>('/finance/entries', {
        ...header, flow: form.flow, totalAmount: total,
        ...(form.custom
          ? { schedule: schedule.map((s) => ({ dueDate: s.dueDate, amount: s.amount })) }
          : { installments: Number(form.installments) || 1, firstDueDate: form.firstDueDate, intervalMonths: Number(form.intervalMonths) || 1 }),
      });
    },
    onSuccess: (saved) => {
      invalidate(saved);
      notifySuccess(editing ? 'Lançamento atualizado' : 'Lançamento criado');
      onSaved?.(saved);
      onClose();
    },
    onError: (e) => notifyError(e),
  });

  const valid = form.categoryId && form.description.trim().length >= 2 && (!needsClient || form.clientId)
    && (editing || (total > 0 && schedule.length > 0 && schedule.every((s) => s.dueDate && s.amount > 0)));

  return (
    <Modal opened={opened} onClose={onClose} title={editing ? 'Editar lançamento' : 'Novo lançamento'} size="xl">
      <form onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(); }}>
        <Stack gap="sm">
          {!editing && !flow && (
            <SegmentedControl fullWidth value={form.flow} onChange={(v) => setForm((f) => ({ ...f, flow: v as FinanceFlow, categoryId: null }))}
              data={FINANCE_FLOWS.map((f) => ({ value: f, label: FINANCE_FLOW_LABELS[f] }))} />
          )}
          <Text fz="xs" c="dimmed">{FINANCE_FLOW_HINTS[form.flow]}</Text>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label="Descrição" required data-autofocus maxLength={200} value={form.description} onChange={(e) => set('description', e.currentTarget.value)}
              placeholder={form.flow === 'CLIENT_FEE' ? 'Ex.: Taxa de análise da LO' : form.flow === 'RECEIVABLE' ? 'Ex.: Honorários — renovação da LO' : 'Ex.: Análises de efluente'} />
            <Select label="Categoria" required data={categories.map((c) => ({ value: c.id, label: c.name }))} value={form.categoryId} onChange={(v) => set('categoryId', v)} searchable />
          </SimpleGrid>
          {!defaults?.processId && (
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <Select
                label="Cliente" required={needsClient} clearable={!needsClient} searchable data={clientOptions} value={form.clientId}
                onChange={(v) => setForm((f) => ({ ...f, clientId: v, processId: null }))}
                searchValue={clientSearch} onSearchChange={setClientSearch} nothingFoundMessage="Nenhum cliente" placeholder="Buscar cliente"
              />
              <Select
                label="Processo de licenciamento" placeholder={form.clientId ? 'Nenhum' : 'Escolha o cliente'} disabled={!form.clientId} clearable searchable
                data={(processesQ.data?.items ?? []).map((p) => ({ value: p.id, label: p.processNumber ? `${p.title} (${p.processNumber})` : p.title }))}
                value={form.processId} onChange={(v) => set('processId', v)}
              />
            </SimpleGrid>
          )}
          <SimpleGrid cols={{ base: 1, sm: form.flow === 'RECEIVABLE' ? 1 : 2 }}>
            {form.flow !== 'RECEIVABLE' && (
              <Select label="Órgão" placeholder="Nenhum" clearable searchable
                data={(agenciesQ.data ?? []).filter((a) => a.status === 'ACTIVE' || a.id === form.agencyId).map((a) => ({ value: a.id, label: `${a.acronym} — ${a.name}` }))}
                value={form.agencyId} onChange={(v) => set('agencyId', v)} />
            )}
            <TextInput label={form.flow === 'CLIENT_FEE' ? 'Nº da guia / DAE / boleto' : 'Nº do documento (nota, boleto, contrato)'} maxLength={120} value={form.reference} onChange={(e) => set('reference', e.currentTarget.value)} />
          </SimpleGrid>
          {form.flow === 'PAYABLE' && (
            <TextInput label="Fornecedor / favorecido" maxLength={160} value={form.counterparty} onChange={(e) => set('counterparty', e.currentTarget.value)} />
          )}

          {!editing && (
            <>
              <Switch label="Parcelas com datas e valores livres" checked={form.custom} onChange={(e) => set('custom', e.currentTarget.checked)} />
              {!form.custom ? (
                <SimpleGrid cols={{ base: 2, sm: 4 }}>
                  <NumberInput label="Valor total" required min={0.01} decimalScale={2} fixedDecimalScale decimalSeparator="," thousandSeparator="." prefix="R$ " value={form.total} onChange={(v) => set('total', v)} />
                  <NumberInput label="Parcelas" min={1} max={MAX_INSTALLMENTS} value={form.installments} onChange={(v) => set('installments', v)} />
                  <TextInput type="date" label={Number(form.installments) > 1 ? '1º vencimento' : 'Vencimento'} required value={form.firstDueDate} onChange={(e) => set('firstDueDate', e.currentTarget.value)} />
                  <Select label="Intervalo" data={[{ value: '1', label: 'Mensal' }, { value: '2', label: 'Bimestral' }, { value: '3', label: 'Trimestral' }, { value: '6', label: 'Semestral' }, { value: '12', label: 'Anual' }]}
                    value={String(form.intervalMonths)} onChange={(v) => set('intervalMonths', Number(v ?? 1))} allowDeselect={false} disabled={Number(form.installments) <= 1} />
                </SimpleGrid>
              ) : (
                <Stack gap={6}>
                  {form.rows.map((r, i) => (
                    <Group key={i} gap="sm" wrap="nowrap">
                      <Text fz="sm" w={24} c="dimmed">{i + 1}</Text>
                      <TextInput type="date" aria-label={`Vencimento da parcela ${i + 1}`} value={r.dueDate} onChange={(e) => { const rows = [...form.rows]; rows[i] = { ...r, dueDate: e.currentTarget.value }; set('rows', rows); }} />
                      <NumberInput aria-label={`Valor da parcela ${i + 1}`} min={0.01} decimalScale={2} fixedDecimalScale decimalSeparator="," thousandSeparator="." prefix="R$ " value={r.amount}
                        onChange={(v) => { const rows = [...form.rows]; rows[i] = { ...r, amount: v }; set('rows', rows); }} style={{ flex: 1 }} />
                      <ActionIcon variant="subtle" color="red" disabled={form.rows.length === 1} onClick={() => set('rows', form.rows.filter((_, j) => j !== i))} aria-label={`Remover parcela ${i + 1}`}><IconTrash size={16} /></ActionIcon>
                    </Group>
                  ))}
                  <Group justify="space-between">
                    <Button variant="subtle" size="xs" leftSection={<IconPlus size={14} />} disabled={form.rows.length >= MAX_INSTALLMENTS}
                      onClick={() => set('rows', [...form.rows, { dueDate: form.rows.at(-1)?.dueDate ? installmentSchedule(form.rows.at(-1)!.dueDate, 2)[1] : todayIso(), amount: '' }])}>
                      Parcela
                    </Button>
                    <Text fz="sm" fw={600}>Total: {formatMoney(customSum)}</Text>
                  </Group>
                </Stack>
              )}
              {schedule.length > 1 && !form.custom && total > 0 && (
                <Table fz="xs" withTableBorder>
                  <Table.Tbody>
                    {schedule.slice(0, 6).map((s, i) => (
                      <Table.Tr key={i}><Table.Td>Parcela {i + 1}</Table.Td><Table.Td>{brDate(s.dueDate)}</Table.Td><Table.Td ta="right">{formatMoney(s.amount)}</Table.Td></Table.Tr>
                    ))}
                    {schedule.length > 6 && <Table.Tr><Table.Td colSpan={3} c="dimmed">… e mais {schedule.length - 6} até {brDate(schedule.at(-1)!.dueDate)}</Table.Td></Table.Tr>}
                  </Table.Tbody>
                </Table>
              )}
            </>
          )}
          {editing && <Alert color="gray" variant="light">Vencimentos, valores e baixas são ajustados por parcela, no detalhe do lançamento.</Alert>}
          <Textarea label="Observações" autosize minRows={2} maxLength={2000} value={form.notes} onChange={(e) => set('notes', e.currentTarget.value)} />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Cancelar</Button>
            <Button type="submit" loading={save.isPending} disabled={!valid}>{editing ? 'Salvar' : `Lançar ${total > 0 ? formatMoney(total) : ''}`}</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
