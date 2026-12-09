import { ActionIcon, Anchor, Button, Divider, Group, Indicator, Popover, ScrollArea, Stack, Text } from '@mantine/core';
import { IconBell, IconBellRinging, IconChecks } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { NotificationPage } from '../api/types';
import { LoadingBlock } from '../components/common';
import { notifyError, notifySuccess } from '../components/notify';
import { enablePush, pushStatus } from './push';
import { NotificationRow, useNotificationActions, useUnreadCount } from './ui';

/** Sino do cabeçalho: contador de não lidas e as mais recentes. */
export function NotificationBell() {
  const [opened, setOpened] = useState(false);
  const count = useUnreadCount();
  const { read, unread, open } = useNotificationActions();
  const recent = useQuery({
    queryKey: ['notifications', 'list', 'recent'],
    queryFn: () => api.get<NotificationPage>('/notifications', { pageSize: 8 }),
    enabled: opened,
  });
  const total = count.data ?? 0;
  const queryClient = useQueryClient();
  const push = useQuery({ queryKey: ['push', 'status'], queryFn: pushStatus, staleTime: Infinity, enabled: opened });
  const activate = useMutation({
    mutationFn: enablePush,
    onSuccess: (s) => {
      queryClient.setQueryData(['push', 'status'], s);
      void queryClient.invalidateQueries({ queryKey: ['push', 'devices'] });
      if (s === 'on') notifySuccess('Pronto: os avisos chegam na hora, mesmo com a aba fechada');
    },
    onError: (e) => notifyError(e),
  });

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" width={380} shadow="md" withinPortal>
      <Popover.Target>
        <Indicator label={total > 99 ? '99+' : total} size={18} color="red" disabled={!total} offset={6} inline>
          <ActionIcon variant="subtle" size="lg" radius="xl" onClick={() => setOpened((o) => !o)} aria-label={`Notificações${total ? ` (${total} não lidas)` : ''}`}>
            <IconBell size={22} />
          </ActionIcon>
        </Indicator>
      </Popover.Target>
      <Popover.Dropdown p={0}>
        <Group justify="space-between" px="md" py="sm">
          <Text fw={700}>Notificações</Text>
          <Button
            size="compact-xs" variant="subtle" leftSection={<IconChecks size={14} />} disabled={!total}
            loading={read.isPending} onClick={() => read.mutate({ all: true })}
          >
            Marcar todas como lidas
          </Button>
        </Group>
        {push.data === 'off' && (
          <Group justify="space-between" wrap="nowrap" px="md" py="xs" bg="var(--mantine-color-yellow-light)">
            <Text fz="sm">Receba os avisos na hora, mesmo com a aba fechada.</Text>
            <Button size="compact-sm" leftSection={<IconBellRinging size={14} />} loading={activate.isPending} onClick={() => activate.mutate()}>
              Ativar
            </Button>
          </Group>
        )}
        <Divider />
        <ScrollArea.Autosize mah={420}>
          {recent.isLoading ? <LoadingBlock /> : !recent.data?.items.length ? (
            <Text c="dimmed" ta="center" fz="sm" py="xl">Nenhuma notificação por aqui.</Text>
          ) : (
            <Stack gap={0}>
              {recent.data.items.map((n) => (
                <div key={n.id} className="notification-item">
                  <NotificationRow
                    n={n}
                    compact
                    onOpen={(item) => { setOpened(false); open(item); }}
                    onToggleRead={(item) => (item.readAt ? unread.mutate(item.id) : read.mutate({ ids: [item.id] }))}
                  />
                </div>
              ))}
            </Stack>
          )}
        </ScrollArea.Autosize>
        <Divider />
        <Group justify="space-between" px="md" py="xs">
          <Anchor component={Link} to="/agenda" fz="sm" onClick={() => setOpened(false)}>Agenda de prazos</Anchor>
          <Anchor component={Link} to="/notificacoes" fz="sm" onClick={() => setOpened(false)}>Ver todas</Anchor>
        </Group>
      </Popover.Dropdown>
    </Popover>
  );
}
