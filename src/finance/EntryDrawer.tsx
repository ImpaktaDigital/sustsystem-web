import { ActionIcon, Anchor, Badge, Button, Drawer, Group, Menu, Modal, NumberInput, Progress, SimpleGrid, Stack, Table, Text, TextInput } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconArchive, IconArrowBackUp, IconCheck, IconDots, IconPencil, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { FinanceEntry, FinanceInstallment } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { Field, LoadingBlock } from '../components/common';
import { notifyError, notifySuccess } from '../components/notify';
import { FINANCE_FLOW_LABELS, formatMoney, PAYMENT_METHOD_LABELS } from '../lib/shared';
import { EntryModal } from './EntryModal';
import { brDate, FLOW_COLORS, InstallmentBadge, SettleModal, todayIso, useFinanceInvalidate } from './ui';

/** Detalhe do lançamento (aberto por ?lancamento=, inclusive a partir dos avisos): parcelas, baixas e ajustes. */
export function EntryDrawer({ entryId, onClose }: { entryId: string | null; onClose: () => void }) {
  const { can } = useAuth();
  const write = can('finance.write');
  const invalidate = useFinanceInvalidate();
  const [editing, setEditing] = useState(false);
  const [settling, setSettling] = useState<FinanceInstallment | null>(null);
  const [changing, setChanging] = useState<FinanceInstallment | 'new' | null>(null);

  const { data: e, isLoading } = useQuery({
    queryKey: ['finance', 'entry', entryId],
    queryFn: () => api.get<FinanceEntry>(`/finance/entries/${entryId}`),
    enabled: !!entryId,
  });

  const action = useMutation({
    mutationFn: ({ path, method = 'post' }: { path: string; method?: 'post' | 'delete'; done: string }): Promise<FinanceEntry | null> =>
      method === 'delete' ? api.delete<void>(path).then(() => null) : api.post<FinanceEntry>(path, {}),
    onSuccess: (result, { done, method }) => {
      invalidate(result ?? undefined);
      notifySuccess(done);
      if (method === 'delete') onClose();
    },
    onError: (err) => notifyError(err),
  });

  const confirm = (title: string, text: string, label: string, run: () => void, color = 'red') =>
    modals.openConfirmModal({ title, children: <Text fz="sm">{text}</Text>, labels: { confirm: label, cancel: 'Voltar' }, confirmProps: { color }, onConfirm: run });

  const paidPct = e && e.progress.paidAmount + e.progress.openAmount > 0 ? (e.progress.paidAmount / (e.progress.paidAmount + e.progress.openAmount)) * 100 : 0;
  const hasPaid = !!e?.installments.some((i) => i.status === 'PAID');
  const clientName = e?.client ? e.client.tradeName || e.client.name : null;

  return (
    <Drawer opened={!!entryId} onClose={onClose} position="right" size="xl" title={<Text fw={700}>Lançamento</Text>}>
      {isLoading || !e ? <LoadingBlock /> : (
        <Stack>
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <div style={{ minWidth: 0 }}>
              <Text fz="lg" fw={700}>{e.description}</Text>
              <Group gap="xs" mt={4}>
                <Badge color={FLOW_COLORS[e.flow]} variant="light">{FINANCE_FLOW_LABELS[e.flow]}</Badge>
                <Badge color="gray" variant="outline">{e.category.name}</Badge>
                {e.archivedAt && <Badge color="gray">Arquivado</Badge>}
              </Group>
            </div>
            {write && (
              <Menu position="bottom-end">
                <Menu.Target><ActionIcon variant="default" size="lg" aria-label="Mais ações"><IconDots size={18} /></ActionIcon></Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setEditing(true)}>Editar dados</Menu.Item>
                  <Menu.Item leftSection={<IconPlus size={16} />} onClick={() => setChanging('new')}>Adicionar parcela</Menu.Item>
                  {e.archivedAt ? (
                    <Menu.Item leftSection={<IconArrowBackUp size={16} />} onClick={() => action.mutate({ path: `/finance/entries/${e.id}/restore`, done: 'Lançamento restaurado' })}>Restaurar</Menu.Item>
                  ) : (
                    <Menu.Item leftSection={<IconArchive size={16} />}
                      onClick={() => confirm('Arquivar lançamento', 'O lançamento sai das listas e do fluxo de caixa previsto, e seus avisos são encerrados. Pode ser restaurado depois.', 'Arquivar', () => action.mutate({ path: `/finance/entries/${e.id}/archive`, done: 'Lançamento arquivado' }), 'orange')}>
                      Arquivar
                    </Menu.Item>
                  )}
                  <Menu.Item color="red" leftSection={<IconTrash size={16} />} disabled={hasPaid}
                    onClick={() => confirm('Excluir lançamento', 'Use só para lançamento feito por engano. Todas as parcelas serão excluídas.', 'Excluir', () => action.mutate({ path: `/finance/entries/${e.id}`, method: 'delete', done: 'Lançamento excluído' }))}>
                    {hasPaid ? 'Excluir (há parcelas pagas)' : 'Excluir'}
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            )}
          </Group>

          <SimpleGrid cols={3}>
            <Field label="Total">{formatMoney(e.totalAmount)}</Field>
            <Field label={e.flow === 'PAYABLE' ? 'Pago' : e.flow === 'CLIENT_FEE' ? 'Quitado pelo cliente' : 'Recebido'}>{formatMoney(e.progress.paidAmount)}</Field>
            <Field label="Em aberto">
              <Text fz="sm" c={e.progress.overdueAmount > 0 ? 'red' : undefined} fw={e.progress.overdueAmount > 0 ? 600 : undefined}>
                {formatMoney(e.progress.openAmount)}{e.progress.overdueAmount > 0 && ` (${formatMoney(e.progress.overdueAmount)} vencido)`}
              </Text>
            </Field>
          </SimpleGrid>
          <Progress value={paidPct} color="green" size="sm" aria-label={`${Math.round(paidPct)}% quitado`} />
          <Text fz="xs" c="dimmed" mt={-8}>{e.progress.paidCount} de {e.progress.count} parcela(s) quitada(s){e.progress.nextDue ? ` · próximo vencimento ${brDate(e.progress.nextDue)}` : ''}</Text>

          <SimpleGrid cols={2}>
            {clientName && <Field label="Cliente"><Anchor component={Link} to={`/clientes/${e.client!.id}`} fz="sm">{clientName}</Anchor></Field>}
            {e.enterprise && <Field label="Empreendimento"><Anchor component={Link} to={`/empreendimentos/${e.enterprise.id}`} fz="sm">{e.enterprise.name}</Anchor></Field>}
            {e.process && <Field label="Processo"><Anchor component={Link} to={`/licenciamento/processos/${e.process.id}`} fz="sm">{e.process.title}{e.process.processNumber ? ` (${e.process.processNumber})` : ''}</Anchor></Field>}
            {e.license && <Field label="Licença">{e.license.number}</Field>}
            {e.agency && <Field label="Órgão">{e.agency.acronym} — {e.agency.name}</Field>}
            {e.counterparty && <Field label="Fornecedor / favorecido">{e.counterparty}</Field>}
            {e.reference && <Field label={e.flow === 'CLIENT_FEE' ? 'Nº da guia' : 'Nº do documento'}>{e.reference}</Field>}
            <Field label="Lançado por">{e.createdBy?.name ?? '—'} em {brDate(e.createdAt)}</Field>
          </SimpleGrid>
          {e.notes && <Field label="Observações"><Text fz="sm" style={{ whiteSpace: 'pre-wrap' }}>{e.notes}</Text></Field>}

          <Text fw={700} mt="sm">Parcelas</Text>
          <Table fz="sm" verticalSpacing={6} highlightOnHover>
            <Table.Thead>
              <Table.Tr><Table.Th>#</Table.Th><Table.Th>Vencimento</Table.Th><Table.Th ta="right">Valor</Table.Th><Table.Th>Situação</Table.Th><Table.Th /></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {e.installments.map((i) => (
                <Table.Tr key={i.id} c={i.status === 'CANCELLED' ? 'dimmed' : undefined}>
                  <Table.Td>{i.number}</Table.Td>
                  <Table.Td>{brDate(i.dueDate)}</Table.Td>
                  <Table.Td ta="right" td={i.status === 'CANCELLED' ? 'line-through' : undefined}>{formatMoney(i.amount)}</Table.Td>
                  <Table.Td>
                    <Stack gap={2}>
                      <InstallmentBadge i={i} />
                      {i.status === 'PAID' && (
                        <Text fz="xs" c="dimmed">
                          {brDate(i.paidAt)} · {formatMoney(i.paidAmount ?? i.amount)}{i.method ? ` · ${PAYMENT_METHOD_LABELS[i.method]}` : ''}
                        </Text>
                      )}
                      {i.notes && <Text fz="xs" c="dimmed" lineClamp={2}>{i.notes}</Text>}
                    </Stack>
                  </Table.Td>
                  <Table.Td ta="right">
                    {write && (
                      <Group gap={4} justify="flex-end" wrap="nowrap">
                        {i.status === 'OPEN' && (
                          <Button size="compact-xs" leftSection={<IconCheck size={14} />} onClick={() => setSettling(i)}>Baixa</Button>
                        )}
                        <Menu position="bottom-end">
                          <Menu.Target><ActionIcon variant="subtle" size="sm" aria-label={`Ações da parcela ${i.number}`}><IconDots size={16} /></ActionIcon></Menu.Target>
                          <Menu.Dropdown>
                            {i.status === 'OPEN' && <Menu.Item leftSection={<IconPencil size={14} />} onClick={() => setChanging(i)}>Alterar vencimento ou valor</Menu.Item>}
                            {i.status !== 'OPEN' && (
                              <Menu.Item leftSection={<IconArrowBackUp size={14} />} onClick={() => action.mutate({ path: `/finance/installments/${i.id}/reopen`, done: 'Parcela reaberta' })}>
                                {i.status === 'PAID' ? 'Estornar baixa' : 'Reativar'}
                              </Menu.Item>
                            )}
                            {i.status === 'OPEN' && (
                              <Menu.Item color="red" leftSection={<IconX size={14} />}
                                onClick={() => confirm('Cancelar parcela', `A parcela ${i.number} (${formatMoney(i.amount)}) deixa de ser cobrada e sai do total do lançamento.`, 'Cancelar parcela', () => action.mutate({ path: `/finance/installments/${i.id}/cancel`, done: 'Parcela cancelada' }))}>
                                Cancelar parcela
                              </Menu.Item>
                            )}
                          </Menu.Dropdown>
                        </Menu>
                      </Group>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Stack>
      )}
      <EntryModal opened={editing} entry={e} onClose={() => setEditing(false)} />
      <SettleModal installment={settling} label={settling && e ? `${e.description} — parcela ${settling.number}/${e.installments.length}` : undefined} onClose={() => setSettling(null)} />
      {e && <InstallmentModal entryId={e.id} target={changing} onClose={() => setChanging(null)} />}
    </Drawer>
  );
}

/** Nova parcela ou ajuste de vencimento/valor de uma parcela em aberto. */
function InstallmentModal({ entryId, target, onClose }: { entryId: string; target: FinanceInstallment | 'new' | null; onClose: () => void }) {
  const invalidate = useFinanceInvalidate();
  const isNew = target === 'new';
  const current = target && target !== 'new' ? target : null;
  const [dueDate, setDueDate] = useState('');
  const [amount, setAmount] = useState<number | string>('');
  const [seen, setSeen] = useState<typeof target>(null);
  if (target !== seen) {
    setSeen(target);
    setDueDate(current ? current.dueDate.slice(0, 10) : todayIso());
    setAmount(current ? current.amount : '');
  }
  const save = useMutation({
    mutationFn: () => isNew
      ? api.post<FinanceEntry>(`/finance/entries/${entryId}/installments`, { dueDate, amount: Number(amount) })
      : api.patch<FinanceEntry>(`/finance/installments/${current!.id}`, { dueDate, amount: Number(amount) }),
    onSuccess: (entry) => { invalidate(entry); notifySuccess(isNew ? 'Parcela adicionada' : 'Parcela atualizada'); onClose(); },
    onError: (err) => notifyError(err),
  });
  return (
    (
      <Modal opened={!!target} title={isNew ? 'Adicionar parcela' : `Parcela ${current?.number ?? ''}`} onClose={onClose}>
        <form onSubmit={(ev) => { ev.preventDefault(); save.mutate(); }}>
          <Stack gap="sm">
            <Group grow>
              <TextInput type="date" label="Vencimento" required value={dueDate} onChange={(ev) => setDueDate(ev.currentTarget.value)} />
              <NumberInput label="Valor" required min={0.01} decimalScale={2} fixedDecimalScale decimalSeparator="," thousandSeparator="." prefix="R$ " value={amount} onChange={setAmount} />
            </Group>
            <Text fz="xs" c="dimmed">O total do lançamento é recalculado.</Text>
            <Group justify="flex-end">
              <Button variant="default" onClick={onClose}>Cancelar</Button>
              <Button type="submit" loading={save.isPending} disabled={!dueDate || !(Number(amount) > 0)}>Salvar</Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    )
  );
}
