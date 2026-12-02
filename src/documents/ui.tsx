import { Badge, Group, Text, Tooltip } from '@mantine/core';
import { DOCUMENT_EXPIRING_DAYS, DOCUMENT_STATUS_LABELS, type DocumentStatus } from '../lib/shared';
import type { DocumentItem } from '../api/types';

const STATUS_COLORS: Record<DocumentStatus, string> = {
  PENDING: 'yellow',
  RECEIVED: 'blue',
  APPROVED: 'forest',
  REJECTED: 'red',
};

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  return <Badge color={STATUS_COLORS[status]} variant="light">{DOCUMENT_STATUS_LABELS[status]}</Badge>;
}

/** Data AAAA-MM-DD (coluna DATE, vem como meia-noite UTC) em dd/mm/aaaa, sem deslocar o dia pelo fuso. */
export function formatDay(value?: string | null) {
  if (!value) return '—';
  const [y, m, d] = value.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

/** Dias entre hoje (no navegador) e a data (negativo = passou). */
export function daysUntil(value: string) {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  const target = Date.UTC(y, m - 1, d);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}

/** Validade com destaque: vencido (vermelho) ou vencendo em até 30 dias (laranja). */
export function ExpiryText({ value }: { value: string | null }) {
  if (!value) return <Text fz="sm" c="dimmed">—</Text>;
  const days = daysUntil(value);
  if (days < 0) return <Tooltip label={`Vencido há ${-days} dia(s)`}><Text fz="sm" c="red" fw={600}>{formatDay(value)}</Text></Tooltip>;
  if (days <= DOCUMENT_EXPIRING_DAYS) return <Tooltip label={days === 0 ? 'Vence hoje' : `Vence em ${days} dia(s)`}><Text fz="sm" c="orange.7" fw={600}>{formatDay(value)}</Text></Tooltip>;
  return <Text fz="sm">{formatDay(value)}</Text>;
}

/** Prazo da pendência (só destaca enquanto o documento ainda precisa de ação). */
export function DueText({ doc }: { doc: Pick<DocumentItem, 'dueDate' | 'status'> }) {
  if (!doc.dueDate) return null;
  const open = doc.status === 'PENDING' || doc.status === 'REJECTED';
  const late = open && daysUntil(doc.dueDate) < 0;
  return (
    <Group gap={4} wrap="nowrap">
      <Text fz="xs" c={late ? 'red' : 'dimmed'} fw={late ? 600 : undefined}>Prazo {formatDay(doc.dueDate)}{late ? ' (atrasado)' : ''}</Text>
    </Group>
  );
}
