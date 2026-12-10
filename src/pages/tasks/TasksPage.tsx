import { Badge, Button, Card, Checkbox, Group, Stack, Switch, Tabs, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import type { Task, TaskPage, TaskPriority, TaskSituation } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { EmptyState, LoadingBlock, PageHeader } from '../../components/common';
import { notifyError } from '../../components/notify';
import { dueText, TASK_PRIORITY_LABELS } from '../../lib/shared';
import { TaskModal } from './TaskModal';
import { canEditTask } from './taskRules';
import { ListPager } from '../../components/ListPager';
import { usePaging } from '../../lib/paging';

const SITUATIONS: Array<{ value: TaskSituation; label: string; count?: 'open' | 'overdue' | 'today' | 'week' }> = [
  { value: 'open', label: 'Em aberto', count: 'open' },
  { value: 'overdue', label: 'Vencidas', count: 'overdue' },
  { value: 'today', label: 'Hoje', count: 'today' },
  { value: 'week', label: 'Próximos 7 dias', count: 'week' },
  { value: 'done', label: 'Concluídas' },
  { value: 'all', label: 'Todas' },
];

export const PRIORITY_COLORS: Record<TaskPriority, string> = { LOW: 'gray', NORMAL: 'brand', HIGH: 'orange', URGENT: 'red' };
const todayIso = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

/** Tarefas da equipe (US87–US90). A tarefa aberta fica na URL (?tarefa=), para links de notificações. */
export function TasksPage() {
  const { can, me } = useAuth();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const situation = (SITUATIONS.find((s) => s.value === params.get('situacao'))?.value ?? 'open') as TaskSituation;
  const openId = params.get('tarefa');
  const manager = can('tasks.manage');
  const seesAll = can('tasks.read_all');
  const onlyMine = params.get('minhas') === '1';
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search.trim(), 300);
  const paging = usePaging();
  const { page, setPage, pageSize } = paging;
  const [creating, setCreating] = useState(false);

  const set = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) (v ? p.set(k, v) : p.delete(k));
    setParams(p, { replace: true });
  };

  const list = useQuery({
    queryKey: ['tasks', 'list', situation, onlyMine, debounced, page, pageSize],
    queryFn: () => api.get<TaskPage>('/tasks', { situation, assigneeId: onlyMine ? 'me' : undefined, q: debounced || undefined, page, pageSize }),
  });
  const toggle = useMutation({
    mutationFn: (t: Task) => api.patch<Task>(`/tasks/${t.id}`, { status: t.status === 'DONE' ? 'OPEN' : 'DONE' }),
    onSuccess: () => {
      for (const key of [['tasks'], ['agenda'], ['notifications']]) queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (e) => notifyError(e),
  });
  const counts = list.data?.counts;
  const today = todayIso();

  return (
    <>
      <PageHeader
        title="Tarefas"
        description={seesAll
          ? 'Todas as tarefas da equipe, com prazo, prioridade, responsável e vínculo com empreendimentos e processos.'
          : 'Tarefas em aberto da equipe (inclusive as de processos) e, entre as concluídas, as suas e as que você criou.'}
        actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Nova tarefa</Button>}
      />
      <Card withBorder padding="md">
        <Tabs value={situation} onChange={(v) => { setPage(1); set({ situacao: v === 'open' ? null : v }); }} mb="md">
          <Tabs.List>
            {SITUATIONS.map((s) => (
              <Tabs.Tab
                key={s.value} value={s.value}
                rightSection={s.count && counts?.[s.count] ? <Badge size="sm" variant="light" color={s.value === 'overdue' ? 'red' : 'gray'}>{counts[s.count]}</Badge> : undefined}
              >
                {s.label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs>
        <Group justify="space-between" mb="sm" wrap="wrap">
          <TextInput placeholder="Buscar tarefa" leftSection={<IconSearch size={16} />} value={search} onChange={(e) => { setSearch(e.currentTarget.value); setPage(1); }} w={300} />
          <Switch label={`Somente atribuídas a mim${counts ? ` (${counts.mine} em aberto)` : ''}`} checked={onlyMine} onChange={(e) => { setPage(1); set({ minhas: e.currentTarget.checked ? '1' : null }); }} />
        </Group>
        {list.isLoading ? <LoadingBlock /> : !list.data?.items.length ? (
          <EmptyState>{situation === 'open' && !debounced ? 'Nenhuma tarefa em aberto. Use “Nova tarefa” para registrar o que precisa ser feito.' : 'Nenhuma tarefa com estes filtros.'}</EmptyState>
        ) : (
          <Stack gap={0}>
            {list.data.items.map((t) => {
              const finished = t.status === 'DONE' || t.status === 'CANCELLED';
              const late = !finished && t.dueDate && t.dueDate.slice(0, 10) < today;
              const editable = canEditTask(t, me?.user.id, manager);
              return (
                <Group key={t.id} wrap="nowrap" gap="sm" className="task-row" data-finished={finished || undefined}>
                  <Checkbox
                    aria-label={t.status === 'DONE' ? `Reabrir ${t.title}` : `Concluir ${t.title}`}
                    // Marca na hora; a linha sai da lista quando a consulta é atualizada
                    checked={toggle.isPending && toggle.variables?.id === t.id ? t.status !== 'DONE' : t.status === 'DONE'}
                    disabled={!editable || t.status === 'CANCELLED' || toggle.isPending}
                    title={editable ? undefined : 'Somente quem criou, o responsável ou a gestão pode concluir'}
                    onChange={() => toggle.mutate(t)}
                  />
                  <UnstyledButton onClick={() => set({ tarefa: t.id })} style={{ flex: 1, minWidth: 0 }}>
                    <Stack gap={2}>
                      <Text fw={600} fz="sm" td={finished ? 'line-through' : undefined} c={finished ? 'dimmed' : undefined} lineClamp={1}>{t.title}</Text>
                      <Text fz="xs" c="dimmed" lineClamp={1}>
                        {[t.assignee?.name ?? 'Sem responsável', t.enterprise?.name, t.process?.title, t.status === 'CANCELLED' ? 'cancelada' : null].filter(Boolean).join(' · ')}
                      </Text>
                    </Stack>
                  </UnstyledButton>
                  {t.priority !== 'NORMAL' && <Badge size="sm" variant="light" color={PRIORITY_COLORS[t.priority]}>{TASK_PRIORITY_LABELS[t.priority]}</Badge>}
                  {t.dueDate && !finished && (
                    <Text fz="sm" fw={600} c={late ? 'red' : t.dueDate.slice(0, 10) === today ? 'orange' : 'dimmed'} style={{ whiteSpace: 'nowrap' }}>
                      {dueText(t.dueDate.slice(0, 10), today)}
                    </Text>
                  )}
                </Group>
              );
            })}
          </Stack>
        )}
        <ListPager paging={paging} total={list.data?.total} noun={['tarefa', 'tarefas']} />
      </Card>
      <TaskModal opened={creating} onClose={() => setCreating(false)} />
      <TaskModal opened={!!openId} taskId={openId} onClose={() => set({ tarefa: null })} />
    </>
  );
}
