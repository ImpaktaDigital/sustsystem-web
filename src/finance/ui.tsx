import { Badge, Button, Group, Modal, NumberInput, Select, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { FinanceEntry, FinanceFlow, FinanceInstallment, PaymentMethod } from '../api/types';
import { notifyError, notifySuccess } from '../components/notify';
import { formatMoney, PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from '../lib/shared';

export const FLOW_COLORS: Record<FinanceFlow, string> = { RECEIVABLE: 'green', PAYABLE: 'red', CLIENT_FEE: 'yellow' };
export const todayIso = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
export const brDate = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');

/** Atualiza tudo o que depende de lançamentos (listas, resumo, fluxo, agenda e avisos). */
export function useFinanceInvalidate() {
  const queryClient = useQueryClient();
  return (entry?: FinanceEntry) => {
    if (entry) queryClient.setQueryData(['finance', 'entry', entry.id], entry);
    for (const key of [['finance'], ['agenda'], ['notifications']]) queryClient.invalidateQueries({ queryKey: key });
  };
}

export function InstallmentBadge({ i }: { i: Pick<FinanceInstallment, 'status' | 'overdue' | 'dueDate'> }) {
  if (i.status === 'PAID') return <Badge color="green" variant="light">Paga</Badge>;
  if (i.status === 'CANCELLED') return <Badge color="gray" variant="light">Cancelada</Badge>;
  if (i.overdue) return <Badge color="red" variant="light">Vencida</Badge>;
  if (i.dueDate.slice(0, 10) === todayIso()) return <Badge color="orange" variant="light">Vence hoje</Badge>;
  return <Badge color="blue" variant="light">Em aberto</Badge>;
}

/** Baixa da parcela: data, valor pago (juros/desconto) e forma de pagamento. */
export function SettleModal({ installment, label, onClose }: { installment: Pick<FinanceInstallment, 'id' | 'amount' | 'number' | 'dueDate'> | null; label?: string; onClose: () => void }) {
  const invalidate = useFinanceInvalidate();
  const [paidAt, setPaidAt] = useState(todayIso());
  const [amount, setAmount] = useState<number | string>('');
  const [method, setMethod] = useState<PaymentMethod>('PIX');
  const [notes, setNotes] = useState('');
  useEffect(() => {
    if (!installment) return;
    setPaidAt(todayIso());
    setAmount(installment.amount);
    setNotes('');
  }, [installment]);
  const save = useMutation({
    mutationFn: () => api.post<FinanceEntry>(`/finance/installments/${installment!.id}/settle`, {
      paidAt, paidAmount: Number(amount), method, notes: notes.trim() || null,
    }),
    onSuccess: (entry) => { invalidate(entry); notifySuccess('Baixa registrada'); onClose(); },
    onError: (e) => notifyError(e),
  });
  const diff = installment ? Math.round((Number(amount) - installment.amount) * 100) / 100 : 0;
  return (
    <Modal opened={!!installment} onClose={onClose} title="Dar baixa" size="md">
      {installment && (
        <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Stack gap="sm">
            <Text fz="sm">{label ?? `Parcela ${installment.number}`} · vencimento {brDate(installment.dueDate)} · {formatMoney(installment.amount)}</Text>
            <Group grow align="flex-start">
              <TextInput type="date" label="Data do pagamento" required value={paidAt} max={todayIso()} onChange={(e) => setPaidAt(e.currentTarget.value)} />
              <NumberInput
                label="Valor pago" required min={0} decimalScale={2} fixedDecimalScale decimalSeparator="," thousandSeparator="." prefix="R$ "
                value={amount} onChange={setAmount}
                description={diff > 0 ? `Juros/multa: ${formatMoney(diff)}` : diff < 0 ? `Desconto: ${formatMoney(-diff)}` : undefined}
              />
            </Group>
            <Select label="Forma de pagamento" data={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))} value={method} onChange={(v) => setMethod((v ?? 'PIX') as PaymentMethod)} allowDeselect={false} />
            <Textarea label="Observações" placeholder="Comprovante, autenticação, conta..." autosize minRows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
            <Group justify="flex-end">
              <Button variant="default" onClick={onClose}>Voltar</Button>
              <Button type="submit" color="green" loading={save.isPending} disabled={amount === '' || !paidAt}>Confirmar baixa</Button>
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  );
}
