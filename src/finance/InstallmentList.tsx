import { Badge, Button, Group, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';
import { useState } from 'react';
import type { FinanceFlow, InstallmentRow } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { dueText, formatMoney, PAYMENT_METHOD_LABELS } from '../lib/shared';
import { brDate, FLOW_COLORS, SettleModal, todayIso } from './ui';

const SHORT: Record<FinanceFlow, string> = { RECEIVABLE: 'Receber', PAYABLE: 'Pagar', CLIENT_FEE: 'Taxa cliente' };

/** Linhas de parcelas (contas a receber/pagar e taxas): vencimento, vínculo, valor e baixa em um clique. */
export function InstallmentList({ rows, onOpen, showFlow }: { rows: InstallmentRow[]; onOpen: (entryId: string) => void; showFlow?: boolean }) {
  const { can } = useAuth();
  const write = can('finance.write');
  const [settling, setSettling] = useState<InstallmentRow | null>(null);
  const today = todayIso();
  return (
    <>
      <Stack gap={0}>
        {rows.map((i) => {
          const due = i.dueDate.slice(0, 10);
          const who = i.entry.client ? i.entry.client.tradeName || i.entry.client.name : i.entry.counterparty;
          const parts = [
            who, i.entry.agency?.acronym, i.entry.process?.title, i.entry.category.name,
            i.entry.installmentCount > 1 ? `parcela ${i.number}/${i.entry.installmentCount}` : null,
            i.entry.reference,
          ].filter(Boolean);
          return (
            <Group key={i.id} wrap="nowrap" gap="sm" className="installment-row" data-late={i.overdue || undefined}>
              <UnstyledButton onClick={() => onOpen(i.entry.id)} style={{ flex: 1, minWidth: 0 }} aria-label={`Abrir ${i.entry.description}`}>
                <Stack gap={2}>
                  <Group gap={6} wrap="nowrap">
                    {showFlow && <Badge size="xs" variant="light" style={{ flexShrink: 0 }} color={FLOW_COLORS[i.entry.flow]}>{SHORT[i.entry.flow]}</Badge>}
                    <Text fw={600} fz="sm" lineClamp={1}>{i.entry.description}</Text>
                  </Group>
                  <Text fz="xs" c="dimmed" lineClamp={1}>{parts.join(' · ')}</Text>
                </Stack>
              </UnstyledButton>
              <Stack gap={0} align="flex-end" style={{ whiteSpace: 'nowrap' }}>
                <Text fz="sm" fw={700}>{formatMoney(i.status === 'PAID' ? (i.paidAmount ?? i.amount) : i.amount)}</Text>
                {i.status === 'PAID' ? (
                  <Text fz="xs" c="green.8">Pago em {brDate(i.paidAt)}{i.method ? ` · ${PAYMENT_METHOD_LABELS[i.method]}` : ''}</Text>
                ) : i.status === 'CANCELLED' ? (
                  <Text fz="xs" c="dimmed">Cancelada</Text>
                ) : (
                  <Text fz="xs" fw={600} c={i.overdue ? 'red' : due === today ? 'orange' : 'dimmed'}>{brDate(due)} · {dueText(due, today)}</Text>
                )}
              </Stack>
              {write && (
                <Button size="xs" variant="light" leftSection={<IconCheck size={14} />} onClick={() => setSettling(i)}
                  style={{ visibility: i.status === 'OPEN' ? 'visible' : 'hidden' }} aria-label={`Dar baixa em ${i.entry.description}`}>
                  Baixa
                </Button>
              )}
            </Group>
          );
        })}
      </Stack>
      <SettleModal
        installment={settling}
        label={settling ? `${settling.entry.description}${settling.entry.installmentCount > 1 ? ` — parcela ${settling.number}/${settling.entry.installmentCount}` : ''}` : undefined}
        onClose={() => setSettling(null)}
      />
    </>
  );
}
