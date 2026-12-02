import { Badge, Group, Progress, Text, Tooltip } from '@mantine/core';
import type { LicenseItem } from '../api/types';
import { daysUntil, formatDay } from '../documents/ui';
import { LICENSE_STATUS_LABELS, PROCESS_STATUS_LABELS, type ProcessStatus } from '../lib/shared';

const PROCESS_COLORS: Record<ProcessStatus, string> = {
  PREPARING: 'gray',
  FILED: 'blue',
  REQUIREMENTS: 'orange',
  COMPLETED: 'forest',
  DENIED: 'red',
  CANCELLED: 'gray',
};

export function ProcessStatusBadge({ status }: { status: ProcessStatus }) {
  return <Badge color={PROCESS_COLORS[status]} variant={status === 'CANCELLED' ? 'outline' : 'light'}>{PROCESS_STATUS_LABELS[status]}</Badge>;
}

export function StageProgress({ done, total }: { done: number; total: number }) {
  if (!total) return <Text fz="xs" c="dimmed">sem etapas</Text>;
  return (
    <Tooltip label={`${done} de ${total} etapas concluídas`}>
      <Group gap={6} wrap="nowrap">
        <Progress value={(done / total) * 100} w={70} size="sm" color="forest" />
        <Text fz="xs" c="dimmed">{done}/{total}</Text>
      </Group>
    </Tooltip>
  );
}

/** Situação da licença considerando a validade: vigente, renovação a requerer, vencida, substituída ou cancelada. */
export function licenseState(l: Pick<LicenseItem, 'status' | 'expiresAt' | 'renewalDueDate'>) {
  if (l.status !== 'ACTIVE') return { label: LICENSE_STATUS_LABELS[l.status], color: 'gray' };
  if (l.expiresAt && daysUntil(l.expiresAt) < 0) return { label: 'Vencida', color: 'red' };
  if (l.renewalDueDate && daysUntil(l.renewalDueDate) <= 0) return { label: 'Renovação a requerer', color: 'orange' };
  return { label: 'Vigente', color: 'forest' };
}

export function LicenseStateBadge({ license }: { license: Pick<LicenseItem, 'status' | 'expiresAt' | 'renewalDueDate'> }) {
  const s = licenseState(license);
  return <Badge color={s.color} variant="light">{s.label}</Badge>;
}

/** Prazo para requerer a renovação, com destaque quando já chegou. */
export function RenewalText({ license }: { license: Pick<LicenseItem, 'status' | 'expiresAt' | 'renewalDueDate'> }) {
  if (!license.renewalDueDate || license.status !== 'ACTIVE') return null;
  const days = daysUntil(license.renewalDueDate);
  const expired = license.expiresAt && daysUntil(license.expiresAt) < 0;
  if (expired) return null;
  return (
    <Text fz="xs" c={days <= 0 ? 'orange.7' : 'dimmed'} fw={days <= 0 ? 600 : undefined}>
      Renovar até {formatDay(license.renewalDueDate)}{days < 0 ? ` (passou há ${-days} dia(s))` : days === 0 ? ' (hoje)' : ''}
    </Text>
  );
}
