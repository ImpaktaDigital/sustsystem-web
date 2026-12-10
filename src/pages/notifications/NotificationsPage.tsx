import { Button, Card, Checkbox, Grid, Group, SegmentedControl, Select, Stack, Switch, Text, Title } from '@mantine/core';
import { IconChecks } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import type { NotificationCategory, NotificationPage, NotificationPreferences } from '../../api/types';
import { PushSettings } from '../../notifications/PushSettings';
import { EmptyState, LoadingBlock, PageHeader } from '../../components/common';
import { notifyError, notifySuccess } from '../../components/notify';
import { NOTIFICATION_CATEGORIES, NOTIFICATION_CATEGORY_LABELS } from '../../lib/shared';
import { NotificationRow, useNotificationActions } from '../../notifications/ui';
import { ListPager } from '../../components/ListPager';
import { usePaging } from '../../lib/paging';

type View = 'unread' | 'all' | 'history';

/** Central de notificações do usuário (prazos, tarefas, revisões, andamento) e preferências de aviso. */
export function NotificationsPage() {
  const [view, setView] = useState<View>('unread');
  const [category, setCategory] = useState<NotificationCategory | null>(null);
  const paging = usePaging();
  const { page, setPage, pageSize } = paging;
  const { read, unread, open } = useNotificationActions();

  const list = useQuery({
    queryKey: ['notifications', 'list', view, category, page, pageSize],
    queryFn: () => api.get<NotificationPage>('/notifications', {
      unread: view === 'unread' || undefined, includeResolved: view === 'history' || undefined, category: category ?? undefined, page, pageSize,
    }),
  });

  return (
    <>
      <PageHeader
        title="Notificações"
        description="Prazos que se aproximam ou venceram, tarefas, responsabilidades, revisões e andamento dos processos."
        actions={(
          <Button variant="light" leftSection={<IconChecks size={16} />} disabled={!list.data?.unread} loading={read.isPending} onClick={() => read.mutate({ all: true })}>
            Marcar todas como lidas
          </Button>
        )}
      />
      <Grid gutter="lg">
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Card withBorder padding="md">
            <Group justify="space-between" mb="sm" wrap="wrap">
              <SegmentedControl
                value={view}
                onChange={(v) => { setView(v as View); setPage(1); }}
                data={[
                  { value: 'unread', label: `Não lidas${list.data && view === 'unread' ? ` (${list.data.total})` : ''}` },
                  { value: 'all', label: 'Todas' },
                  { value: 'history', label: 'Histórico' },
                ]}
              />
              <Select
                placeholder="Todas as categorias" clearable w={260} aria-label="Categoria"
                data={NOTIFICATION_CATEGORIES.map((c) => ({ value: c, label: NOTIFICATION_CATEGORY_LABELS[c] }))}
                value={category} onChange={(v) => { setCategory(v as NotificationCategory | null); setPage(1); }}
              />
            </Group>
            {view === 'history' && <Text fz="xs" c="dimmed" mb="sm">Inclui avisos já resolvidos (ex.: licença renovada, tarefa concluída, exigência respondida).</Text>}
            {list.isLoading ? <LoadingBlock /> : !list.data?.items.length ? (
              <EmptyState>{view === 'unread' ? 'Tudo em dia: nenhuma notificação não lida.' : 'Nenhuma notificação.'}</EmptyState>
            ) : (
              <Stack gap={0}>
                {list.data.items.map((n) => (
                  <div key={n.id} className="notification-item">
                    <NotificationRow n={n} onOpen={open} onToggleRead={(item) => (item.readAt ? unread.mutate(item.id) : read.mutate({ ids: [item.id] }))} />
                  </div>
                ))}
              </Stack>
            )}
            <ListPager paging={paging} total={list.data?.total} noun={['aviso', 'avisos']} />
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Stack gap="md">
            <PushSettings />
            <PreferencesCard />
          </Stack>
        </Grid.Col>
      </Grid>
    </>
  );
}

function PreferencesCard() {
  const queryClient = useQueryClient();
  const prefs = useQuery({ queryKey: ['notifications', 'preferences'], queryFn: () => api.get<NotificationPreferences>('/notifications/preferences') });
  const save = useMutation({
    mutationFn: (body: Partial<Pick<NotificationPreferences, 'emailDigest' | 'mutedCategories'>>) => api.put<NotificationPreferences>('/notifications/preferences', body),
    onSuccess: (data) => {
      queryClient.setQueryData(['notifications', 'preferences'], data);
      notifySuccess('Preferências salvas');
    },
    onError: (e) => notifyError(e),
  });
  const p = prefs.data;
  const muted = new Set(p?.mutedCategories ?? []);
  const toggle = (c: NotificationCategory, on: boolean) => {
    const next = new Set(muted);
    if (on) next.delete(c);
    else next.add(c);
    save.mutate({ mutedCategories: [...next] });
  };

  return (
    <Card withBorder padding="md">
      <Title order={4} mb="xs">Preferências</Title>
      {!p ? <LoadingBlock /> : (
        <Stack gap="sm">
          <Switch
            label="Resumo diário por e-mail"
            description="Um e-mail por dia, a partir das 7h, com os avisos novos ainda não lidos."
            checked={p.emailDigest}
            disabled={save.isPending}
            onChange={(e) => save.mutate({ emailDigest: e.currentTarget.checked })}
          />
          <Text fz="sm" fw={600} mt="xs">Receber avisos de</Text>
          {NOTIFICATION_CATEGORIES.filter((c) => c !== 'SYSTEM').map((c) => (
            <Checkbox
              key={c}
              label={NOTIFICATION_CATEGORY_LABELS[c]}
              checked={!muted.has(c)}
              disabled={save.isPending}
              onChange={(e) => toggle(c, e.currentTarget.checked)}
            />
          ))}
          <Text fz="xs" c="dimmed">Prazos vencidos continuam na agenda mesmo com a categoria desligada.</Text>
        </Stack>
      )}
    </Card>
  );
}
