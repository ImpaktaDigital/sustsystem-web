import { Anchor, Button, Group, Modal, SegmentedControl, Select, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { modals } from '@mantine/modals';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import type { Enterprise, Paginated, Task, TaskPriority, TaskStatus } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { notifyError, notifySuccess } from '../../components/notify';
import { formatDateTime } from '../../lib/masks';
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, TASK_STATUSES, TASK_STATUS_LABELS } from '../../lib/shared';
import { canEditTask } from './taskRules';

interface Member { id: string; name: string }

interface Props {
  opened: boolean;
  onClose: () => void;
  /** Tarefa a editar (ou o id, carregado aqui). */
  taskId?: string | null;
  /** Vínculos fixos ao criar a partir de um empreendimento/processo/documento. */
  defaults?: { enterpriseId?: string; processId?: string; documentId?: string; title?: string };
}

interface Form {
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string;
  assigneeId: string | null;
  enterpriseId: string | null;
}

const empty = (): Form => ({ title: '', description: '', priority: 'NORMAL', status: 'OPEN', dueDate: '', assigneeId: null, enterpriseId: null });

/** Cadastro/edição de tarefa: título, prazo, prioridade, responsável e empreendimento. */
export function TaskModal({ opened, onClose, taskId, defaults }: Props) {
  const { me, can } = useAuth();
  const queryClient = useQueryClient();
  const editing = !!taskId;
  const [form, setForm] = useState<Form>(empty);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const taskQ = useQuery({ queryKey: ['tasks', 'detail', taskId], queryFn: () => api.get<Task>(`/tasks/${taskId}`), enabled: opened && editing });
  const task = taskQ.data;
  useEffect(() => {
    if (!opened) return;
    if (editing && task) {
      setForm({
        title: task.title, description: task.description ?? '', priority: task.priority, status: task.status, dueDate: task.dueDate?.slice(0, 10) ?? '',
        assigneeId: task.assigneeId, enterpriseId: task.enterpriseId,
      });
    } else if (!editing) {
      setForm({ ...empty(), title: defaults?.title ?? '', assigneeId: me?.user.id ?? null, enterpriseId: defaults?.enterpriseId ?? null });
    }
  }, [opened, editing, task, defaults?.title, defaults?.enterpriseId, me?.user.id]);

  const teamQ = useQuery({
    queryKey: ['users', 'team'],
    queryFn: () => api.get<Paginated<Member>>('/users', { status: 'ACTIVE', pageSize: 100 }),
    enabled: opened && can('users.read'),
  });
  const fixedLinks = !!(defaults?.processId || defaults?.documentId || task?.processId || task?.documentId);
  const enterprisesQ = useQuery({
    queryKey: ['enterprises', 'pick', 'all'],
    queryFn: () => api.get<Paginated<Enterprise>>('/enterprises', { status: 'ACTIVE', pageSize: 100 }),
    enabled: opened && can('enterprises.read') && !defaults?.enterpriseId && !fixedLinks,
  });

  const invalidate = () => {
    for (const key of [['tasks'], ['agenda'], ['notifications']]) queryClient.invalidateQueries({ queryKey: key });
  };
  const save = useMutation({
    mutationFn: () => {
      const body = {
        title: form.title.trim(), description: form.description.trim() || null, priority: form.priority, dueDate: form.dueDate || null,
        ...(can('users.read') ? { assigneeId: form.assigneeId } : {}),
        ...(fixedLinks || defaults?.enterpriseId ? {} : { enterpriseId: form.enterpriseId }),
      };
      return editing
        ? api.patch<Task>(`/tasks/${taskId}`, { ...body, status: form.status })
        : api.post<Task>('/tasks', { ...body, processId: defaults?.processId, documentId: defaults?.documentId, enterpriseId: defaults?.enterpriseId ?? body.enterpriseId });
    },
    onSuccess: (t) => {
      queryClient.setQueryData(['tasks', 'detail', t.id], t);
      invalidate();
      notifySuccess(editing ? 'Tarefa atualizada' : 'Tarefa criada');
      onClose();
    },
    onError: (e) => notifyError(e),
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/tasks/${taskId}`),
    onSuccess: () => { invalidate(); notifySuccess('Tarefa excluída'); onClose(); },
    onError: (e) => notifyError(e),
  });
  const canDelete = editing && task && (task.createdById === me?.user.id || can('tasks.manage'));
  // Tarefas de outras pessoas ficam visíveis a todos, mas só quem criou, o responsável ou a gestão altera
  const readOnly = editing && !!task && !canEditTask(task, me?.user.id, can('tasks.manage'));

  const memberOptions = (teamQ.data?.items ?? []).map((m) => ({ value: m.id, label: m.id === me?.user.id ? `${m.name} (eu)` : m.name }));
  if (task?.assignee && !memberOptions.some((o) => o.value === task.assignee!.id)) memberOptions.push({ value: task.assignee.id, label: task.assignee.name });

  return (
    <Modal opened={opened} onClose={onClose} title={editing ? 'Tarefa' : 'Nova tarefa'} size="lg">
      <form onSubmit={(e) => { e.preventDefault(); if (!readOnly) save.mutate(); }}>
        <Stack gap="sm">
          {readOnly && <Text fz="sm" c="dimmed">Somente leitura: apenas quem criou, o responsável ou a gestão podem alterar esta tarefa.</Text>}
          <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'contents' }}>
          <TextInput label="O que fazer" required data-autofocus maxLength={200} value={form.title} onChange={(e) => set('title', e.currentTarget.value)} />
          <Textarea label="Detalhes" autosize minRows={2} maxRows={8} maxLength={4000} value={form.description} onChange={(e) => set('description', e.currentTarget.value)} />
          <Group grow align="flex-start">
            <TextInput type="date" label="Prazo" description="Gera aviso 2 dias antes e no dia" value={form.dueDate} onChange={(e) => set('dueDate', e.currentTarget.value)} />
            {can('users.read') ? (
              <Select label="Responsável" data={memberOptions} value={form.assigneeId} onChange={(v) => set('assigneeId', v)} searchable clearable placeholder="Sem responsável" />
            ) : (
              <TextInput label="Responsável" value={task?.assignee?.name ?? me?.user.name ?? ''} readOnly />
            )}
          </Group>
          <div>
            <Text fz="sm" fw={500} mb={4}>Prioridade</Text>
            <SegmentedControl fullWidth value={form.priority} onChange={(v) => set('priority', v as TaskPriority)} data={TASK_PRIORITIES.map((p) => ({ value: p, label: TASK_PRIORITY_LABELS[p] }))} />
          </div>
          {editing && (
            <div>
              <Text fz="sm" fw={500} mb={4}>Situação</Text>
              <SegmentedControl fullWidth value={form.status} onChange={(v) => set('status', v as TaskStatus)} data={TASK_STATUSES.map((s) => ({ value: s, label: TASK_STATUS_LABELS[s] }))} />
            </div>
          )}
          {!fixedLinks && !defaults?.enterpriseId && can('enterprises.read') && (
            <Select
              label="Empreendimento" placeholder="Nenhum" searchable clearable
              data={(enterprisesQ.data?.items ?? []).map((e) => ({ value: e.id, label: e.name }))
                .concat(task?.enterprise && !(enterprisesQ.data?.items ?? []).some((e) => e.id === task.enterprise!.id) ? [{ value: task.enterprise.id, label: task.enterprise.name }] : [])}
              value={form.enterpriseId} onChange={(v) => set('enterpriseId', v)}
            />
          )}
          </fieldset>
          {task && <TaskLinks task={task} />}
          {task && (
            <Text fz="xs" c="dimmed">
              Criada por {task.createdBy?.name ?? '—'} em {formatDateTime(task.createdAt)}
              {task.completedAt ? ` · ${task.status === 'DONE' ? 'concluída' : 'cancelada'} por ${task.completedBy?.name ?? '—'} em ${formatDateTime(task.completedAt)}` : ''}
            </Text>
          )}
          <Group justify="space-between" mt="sm">
            {canDelete ? (
              <Button
                variant="subtle" color="red" loading={remove.isPending}
                onClick={() => modals.openConfirmModal({
                  title: 'Excluir tarefa', children: <Text fz="sm">Excluir “{task?.title}”? Prefira “Cancelada” para manter o histórico.</Text>,
                  labels: { confirm: 'Excluir', cancel: 'Voltar' }, confirmProps: { color: 'red' }, onConfirm: () => remove.mutate(),
                })}
              >
                Excluir
              </Button>
            ) : <span />}
            <Group>
              <Button variant="default" onClick={onClose}>Fechar</Button>
              {!readOnly && <Button type="submit" loading={save.isPending} disabled={form.title.trim().length < 2}>{editing ? 'Salvar' : 'Criar tarefa'}</Button>}
            </Group>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

/** Vínculos da tarefa, com atalhos. */
export function TaskLinks({ task }: { task: Task }) {
  const links: Array<{ label: string; to: string }> = [];
  if (task.enterprise) links.push({ label: `Empreendimento: ${task.enterprise.name}`, to: `/empreendimentos/${task.enterprise.id}` });
  if (task.process) links.push({ label: `Processo: ${task.process.title}`, to: `/licenciamento/processos/${task.process.id}` });
  if (task.document) links.push({ label: `Documento: ${task.document.title}`, to: `/documentos?documento=${task.document.id}` });
  if (!links.length) return null;
  return (
    <Stack gap={2}>
      {links.map((l) => <Anchor key={l.to} component={Link} to={l.to} fz="sm">{l.label}</Anchor>)}
    </Stack>
  );
}
