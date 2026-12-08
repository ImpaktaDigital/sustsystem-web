import { ActionIcon, Group, Stack, Text, ThemeIcon, Tooltip, UnstyledButton } from '@mantine/core';
import {
  IconCalendarDue, IconChecklist, IconClipboardCheck, IconCoin, IconInfoCircle, IconMail, IconMailOpened, IconProgress, IconUserCheck,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { AppNotification, NotificationCategory, NotificationSeverity } from '../api/types';
import { useAuth } from '../auth/AuthContext';

export const CATEGORY_ICONS: Record<NotificationCategory, ReactNode> = {
  DEADLINE: <IconCalendarDue size={18} />,
  TASK: <IconChecklist size={18} />,
  ASSIGNMENT: <IconUserCheck size={18} />,
  REVIEW: <IconClipboardCheck size={18} />,
  PROGRESS: <IconProgress size={18} />,
  FINANCE: <IconCoin size={18} />,
  SYSTEM: <IconInfoCircle size={18} />,
};

export const SEVERITY_COLORS: Record<NotificationSeverity, string> = { INFO: 'brand', WARNING: 'orange', CRITICAL: 'red' };

/** "agora", "há 5 min", "há 3 h", "ontem", "12/11". */
export function relativeTime(iso: string, now = Date.now()) {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const min = Math.floor(diff / 60_000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  if (h < 48) return 'ontem';
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', ...(h > 24 * 300 ? { year: '2-digit' } : {}) });
}

/** Contador do sino, atualizado a cada minuto e ao voltar para a aba. */
export function useUnreadCount() {
  const { me } = useAuth();
  return useQuery({
    queryKey: ['notifications', 'count'],
    queryFn: () => api.get<{ unread: number }>('/notifications/unread-count').then((r) => r.unread),
    enabled: !!me,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Marcar lidas/não lidas e abrir o destino do aviso. */
export function useNotificationActions() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const refresh = (unread?: number) => {
    if (unread !== undefined) queryClient.setQueryData(['notifications', 'count'], unread);
    queryClient.invalidateQueries({ queryKey: ['notifications', 'list'] });
  };
  const read = useMutation({
    mutationFn: (body: { ids?: string[]; all?: boolean }) => api.post<{ unread: number }>('/notifications/read', body),
    onSuccess: (r) => refresh(r.unread),
  });
  const unread = useMutation({
    mutationFn: (id: string) => api.post<{ unread: number }>(`/notifications/${id}/unread`),
    onSuccess: (r) => refresh(r.unread),
  });
  const open = (n: AppNotification) => {
    if (!n.readAt) read.mutate({ ids: [n.id] });
    if (n.link) navigate(n.link);
  };
  return { read, unread, open };
}

export function NotificationRow({ n, onOpen, onToggleRead, compact }: {
  n: AppNotification;
  onOpen: (n: AppNotification) => void;
  onToggleRead?: (n: AppNotification) => void;
  compact?: boolean;
}) {
  const isUnread = !n.readAt;
  return (
    <Group gap="sm" wrap="nowrap" align="flex-start" className="notification-row" data-unread={isUnread || undefined} data-resolved={!!n.resolvedAt || undefined}>
      <ThemeIcon variant="light" color={SEVERITY_COLORS[n.severity]} radius="xl" size={compact ? 30 : 36}>{CATEGORY_ICONS[n.category]}</ThemeIcon>
      <UnstyledButton onClick={() => onOpen(n)} style={{ flex: 1, minWidth: 0 }} aria-label={n.title}>
        <Stack gap={2}>
          <Text fz="sm" fw={isUnread ? 700 : 500} lineClamp={compact ? 2 : 3}>{n.title}</Text>
          {n.body && <Text fz="xs" c="dimmed" lineClamp={compact ? 2 : 4}>{n.body}</Text>}
          <Text fz="xs" c="dimmed">
            {relativeTime(n.createdAt)}
            {n.actor ? ` · ${n.actor.name}` : ''}
            {n.resolvedAt ? ' · resolvido' : ''}
          </Text>
        </Stack>
      </UnstyledButton>
      {onToggleRead && (
        <Tooltip label={isUnread ? 'Marcar como lida' : 'Marcar como não lida'} withinPortal>
          <ActionIcon variant="subtle" color="gray" onClick={() => onToggleRead(n)} aria-label={isUnread ? 'Marcar como lida' : 'Marcar como não lida'}>
            {isUnread ? <IconMailOpened size={16} /> : <IconMail size={16} />}
          </ActionIcon>
        </Tooltip>
      )}
      {isUnread && <span className="unread-dot" aria-hidden />}
    </Group>
  );
}
