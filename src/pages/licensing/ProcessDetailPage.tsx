import {
  ActionIcon, Alert, Anchor, Badge, Button, Card, Divider, Group, List, Menu, Modal, Select, SimpleGrid, Stack, Table, Tabs, Text, Textarea, TextInput,
  Timeline, Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import {
  IconArrowDown, IconArrowUp, IconChevronDown, IconDots, IconPencil, IconPlus, IconTrash,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import type { ProcessDetail, ProcessEvent, ProcessStage } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { AuditTimeline } from '../../components/AuditTimeline';
import { Field, LoadingBlock, PageHeader } from '../../components/common';
import { notifyError, notifySuccess } from '../../components/notify';
import { DocumentsPanel } from '../../documents/DocumentsPanel';
import { daysUntil, formatDay } from '../../documents/ui';
import { LicenseDrawer } from '../../licensing/LicenseDrawer';
import { LicenseFormModal } from '../../licensing/LicenseFormModal';
import { useTeamOptions } from '../../licensing/options';
import { ProcessFormModal } from '../../licensing/ProcessFormModal';
import { LicenseStateBadge, ProcessStatusBadge, RenewalText, StageProgress } from '../../licensing/ui';
import {
  isOpenProcess, PROCESS_EVENT_KINDS, PROCESS_EVENT_LABELS, PROCESS_STATUS_LABELS, PROCESS_STATUSES, STAGE_STATUS_LABELS, STAGE_STATUSES,
  type ProcessEventKind, type ProcessStatus, type StageStatus,
} from '../../lib/shared';
import { NotFoundPage } from '../NotFoundPage';
import { Paged } from '../../components/ListPager';
import { clickableRow } from '../../a11y/clickableRow';

const STAGE_COLORS: Record<StageStatus, string> = { PENDING: 'gray', IN_PROGRESS: 'blue', DONE: 'forest', SKIPPED: 'gray' };
const EVENT_COLORS: Record<ProcessEventKind, string> = {
  PROTOCOL: 'blue', AGENCY_REQUEST: 'orange', RESPONSE: 'forest', INSPECTION: 'grape', PUBLICATION: 'cyan', MEETING: 'indigo', OTHER: 'gray',
};
/** Situação sugerida ao registrar cada tipo de trâmite. */
const SUGGESTED_STATUS: Partial<Record<ProcessEventKind, ProcessStatus>> = { PROTOCOL: 'FILED', AGENCY_REQUEST: 'REQUIREMENTS', RESPONSE: 'FILED' };
const today = () => new Date().toLocaleDateString('en-CA');

/** Processo de licenciamento (US67–US76): dados, pendências, etapas, trâmites, licenças, documentos e histórico. */
export function ProcessDetailPage() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') ?? 'etapas';
  const [editing, setEditing] = useState(false);
  const [eventModal, setEventModal] = useState<{ open: boolean; event: ProcessEvent | null }>({ open: false, event: null });
  const [stageModal, setStageModal] = useState<{ open: boolean; stage: ProcessStage | null }>({ open: false, stage: null });
  const [licenseModal, setLicenseModal] = useState(false);
  const [openLicense, setOpenLicense] = useState<string | null>(null);
  const [newStage, setNewStage] = useState('');

  const { data: p, isLoading, error } = useQuery({ queryKey: ['processes', 'detail', id], queryFn: () => api.get<ProcessDetail>(`/processes/${id}`) });
  const writable = can('processes.write');

  const apply = (updated: ProcessDetail) => {
    queryClient.setQueryData(['processes', 'detail', id], updated);
    queryClient.invalidateQueries({ queryKey: ['processes', 'list'] });
    queryClient.invalidateQueries({ queryKey: ['processes', 'summary'] });
    queryClient.invalidateQueries({ queryKey: ['audit', 'process', id] });
  };
  const mutate = useMutation({
    mutationFn: ({ method, path, body }: { method: 'post' | 'patch' | 'put' | 'delete'; path: string; body?: unknown; success?: string }) =>
      method === 'delete' ? api.delete<ProcessDetail>(path) : api[method]<ProcessDetail>(path, body as never),
    onSuccess: (updated, vars) => {
      apply(updated);
      if (vars.success) notifySuccess(vars.success);
    },
    onError: (e) => notifyError(e),
  });
  const removeProcess = useMutation({
    mutationFn: () => api.delete(`/processes/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['processes'] });
      notifySuccess('Processo excluído');
      navigate('/licenciamento');
    },
    onError: (e) => notifyError(e),
  });

  if (isLoading) return <LoadingBlock />;
  if (error || !p) return <NotFoundPage />;

  const open = isOpenProcess(p.status);
  const late = (d: string | null) => !!d && daysUntil(d) < 0;
  const setStatus = (status: ProcessStatus) => mutate.mutate({ method: 'patch', path: `/processes/${id}`, body: { status }, success: `Situação: ${PROCESS_STATUS_LABELS[status]}` });
  const moveStage = (index: number, delta: number) => {
    const ids = p.stages.map((s) => s.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    mutate.mutate({ method: 'put', path: `/processes/${id}/stages/order`, body: { ids } });
  };

  // Pendências do processo (US74)
  const lateStages = p.stages.filter((s) => (s.status === 'PENDING' || s.status === 'IN_PROGRESS') && late(s.dueDate));
  const openRequests = p.status === 'REQUIREMENTS' ? p.events.filter((e) => e.kind === 'AGENCY_REQUEST' && e.responseDueDate) : [];
  const pendingItems = [
    ...(open && late(p.deadline) ? [`Prazo do processo vencido em ${formatDay(p.deadline)}`] : []),
    ...lateStages.map((s) => `Etapa atrasada: ${s.name} (prazo ${formatDay(s.dueDate)})`),
    ...openRequests.slice(0, 1).map((e) => `Exigência do órgão: responder até ${formatDay(e.responseDueDate)}${late(e.responseDueDate) ? ' — prazo vencido' : ''}`),
    ...(p.counts.pendingDocuments ? [`${p.counts.pendingDocuments} documento(s) pendente(s) ou reprovado(s)`] : []),
  ];

  const confirmDelete = () =>
    modals.openConfirmModal({
      title: 'Excluir processo',
      children: <Text fz="sm">Use só para processo aberto por engano (sem trâmites, licenças ou documentos). Para encerrar um processo, mude a situação para "Arquivado / cancelado".</Text>,
      labels: { confirm: 'Excluir', cancel: 'Cancelar' },
      confirmProps: { color: 'red' },
      onConfirm: () => removeProcess.mutate(),
    });

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Licenciamento', to: '/licenciamento' }, { label: p.title }]}
        title={<Group gap="sm">{p.title}<ProcessStatusBadge status={p.status} /></Group>}
        description={
          <>
            <Anchor component={Link} to={`/empreendimentos/${p.enterprise.id}?aba=licenciamento`} fz="sm">{p.enterprise.name}</Anchor>
            {' · '}{p.client.tradeName || p.client.name}
            {p.agency && ` · ${p.agency.acronym}`}{p.processNumber && ` · nº ${p.processNumber}`}
          </>
        }
        actions={writable && (
          <>
            <Menu position="bottom-end" withinPortal>
              <Menu.Target><Button variant="default" rightSection={<IconChevronDown size={14} />}>Situação</Button></Menu.Target>
              <Menu.Dropdown>
                {PROCESS_STATUSES.filter((s) => s !== p.status).map((s) => (
                  <Menu.Item key={s} onClick={() => setStatus(s)}>{PROCESS_STATUS_LABELS[s]}</Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>
            <Button leftSection={<IconPencil size={16} />} onClick={() => setEditing(true)}>Editar</Button>
            <Menu position="bottom-end" withinPortal>
              <Menu.Target><ActionIcon variant="subtle" size="lg" aria-label="Mais ações"><IconDots size={18} /></ActionIcon></Menu.Target>
              <Menu.Dropdown>
                <Menu.Item color="red" leftSection={<IconTrash size={14} />} onClick={confirmDelete}>Excluir (aberto por engano)</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </>
        )}
      />

      {pendingItems.length > 0 && open && (
        <Alert color="orange" variant="light" mb="md" title="Pendências">
          <List size="sm" spacing={2}>{pendingItems.map((t) => <List.Item key={t}>{t}</List.Item>)}</List>
        </Alert>
      )}

      <Card withBorder padding="md" mb="md">
        <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="sm">
          <Field label="Tipo">{p.licenseType && `${p.licenseType.acronym} — ${p.licenseType.name}`}</Field>
          <Field label="Órgão">{p.agency?.name}</Field>
          <Field label="Responsável">{p.responsible?.name}</Field>
          <div>
            <Text fz="xs" c="dimmed" tt="uppercase" fw={600}>Etapas</Text>
            <StageProgress {...p.progress} />
          </div>
          <Field label="Abertura">{p.openedAt && formatDay(p.openedAt)}</Field>
          <Field label="Protocolo no órgão">{p.filedAt && formatDay(p.filedAt)}</Field>
          <div>
            <Text fz="xs" c="dimmed" tt="uppercase" fw={600}>Prazo</Text>
            <Text fz="sm" c={open && late(p.deadline) ? 'red' : undefined} fw={open && late(p.deadline) ? 600 : undefined}>{p.deadline ? formatDay(p.deadline) : '—'}</Text>
          </div>
          <Field label={open ? 'Próxima etapa' : 'Encerrado em'}>{open ? p.nextStage?.name : p.closedAt && formatDay(p.closedAt)}</Field>
        </SimpleGrid>
        {p.description && (<><Divider my="sm" /><Field label="Observações">{p.description}</Field></>)}
      </Card>

      <Tabs value={tab} onChange={(v) => setParams(v && v !== 'etapas' ? { aba: v } : {}, { replace: true })} keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="etapas">Etapas ({p.progress.done}/{p.progress.total})</Tabs.Tab>
          <Tabs.Tab value="tramites">Trâmites ({p.events.length})</Tabs.Tab>
          <Tabs.Tab value="licencas">Licenças ({p.licenses.length})</Tabs.Tab>
          {can('documents.read') && <Tabs.Tab value="documentos">Documentos ({p.counts.documents})</Tabs.Tab>}
          {can('audit.read') && <Tabs.Tab value="historico">Histórico</Tabs.Tab>}
        </Tabs.List>

        {/* ── Etapas ── */}
        <Tabs.Panel value="etapas">
          <Card withBorder padding={0}>
            {!p.stages.length ? <Text c="dimmed" ta="center" py="lg" fz="sm">Nenhuma etapa. Adicione as etapas deste processo abaixo.</Text> : (
              <Paged items={p.stages.map((s, i) => ({ s, i }))} noun={['etapa', 'etapas']} p="sm">{(rows) => (
              <Table verticalSpacing="xs">
                <Table.Tbody>
                  {rows.map(({ s, i }) => (
                    <Table.Tr key={s.id} opacity={s.status === 'SKIPPED' ? 0.55 : 1}>
                      <Table.Td w={40}><Text fz="sm" c="dimmed">{i + 1}</Text></Table.Td>
                      <Table.Td>
                        <Text fz="sm" fw={500} td={s.status === 'SKIPPED' ? 'line-through' : undefined}>{s.name}</Text>
                        <Text fz="xs" c="dimmed">
                          {[s.responsible?.name, s.dueDate && `prazo ${formatDay(s.dueDate)}`, s.completedAt && `concluída em ${formatDay(s.completedAt)}`].filter(Boolean).join(' · ')}
                        </Text>
                        {s.notes && <Text fz="xs">{s.notes}</Text>}
                      </Table.Td>
                      <Table.Td w={190}>
                        {writable ? (
                          <Select
                            size="xs" allowDeselect={false} aria-label={`Situação da etapa ${s.name}`}
                            data={STAGE_STATUSES.map((v) => ({ value: v, label: STAGE_STATUS_LABELS[v] }))} value={s.status}
                            onChange={(v) => v && mutate.mutate({ method: 'patch', path: `/processes/${id}/stages/${s.id}`, body: { status: v } })}
                            styles={{ input: { color: `var(--mantine-color-${STAGE_COLORS[s.status]}-7)`, fontWeight: 600 } }}
                          />
                        ) : <Badge color={STAGE_COLORS[s.status]} variant="light">{STAGE_STATUS_LABELS[s.status]}</Badge>}
                      </Table.Td>
                      {writable && (
                        <Table.Td w={110}>
                          <Group gap={2} wrap="nowrap" justify="flex-end">
                            <ActionIcon variant="subtle" size="sm" disabled={i === 0} onClick={() => moveStage(i, -1)} aria-label="Subir"><IconArrowUp size={14} /></ActionIcon>
                            <ActionIcon variant="subtle" size="sm" disabled={i === p.stages.length - 1} onClick={() => moveStage(i, 1)} aria-label="Descer"><IconArrowDown size={14} /></ActionIcon>
                            <Menu position="bottom-end" withinPortal>
                              <Menu.Target><ActionIcon variant="subtle" size="sm" aria-label={`Ações da etapa ${s.name}`}><IconDots size={14} /></ActionIcon></Menu.Target>
                              <Menu.Dropdown>
                                <Menu.Item leftSection={<IconPencil size={14} />} onClick={() => setStageModal({ open: true, stage: s })}>Editar (prazo, responsável)</Menu.Item>
                                <Menu.Item color="red" leftSection={<IconTrash size={14} />} onClick={() => mutate.mutate({ method: 'delete', path: `/processes/${id}/stages/${s.id}` })}>Remover</Menu.Item>
                              </Menu.Dropdown>
                            </Menu>
                          </Group>
                        </Table.Td>
                      )}
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
              )}</Paged>
            )}
            {writable && (
              <Group p="sm" gap="xs" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
                <TextInput
                  placeholder="Nova etapa (ex.: Publicação do pedido em jornal)" style={{ flex: 1 }} maxLength={150}
                  value={newStage} onChange={(e) => setNewStage(e.currentTarget.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && newStage.trim().length >= 2) { mutate.mutate({ method: 'post', path: `/processes/${id}/stages`, body: { name: newStage.trim() } }); setNewStage(''); } }}
                />
                <Button
                  variant="light" leftSection={<IconPlus size={14} />} disabled={newStage.trim().length < 2}
                  onClick={() => { mutate.mutate({ method: 'post', path: `/processes/${id}/stages`, body: { name: newStage.trim() } }); setNewStage(''); }}
                >Adicionar etapa</Button>
              </Group>
            )}
          </Card>
        </Tabs.Panel>

        {/* ── Trâmites ── */}
        <Tabs.Panel value="tramites">
          <Stack>
            {writable && (
              <Group justify="flex-end">
                <Button leftSection={<IconPlus size={16} />} onClick={() => setEventModal({ open: true, event: null })}>Registrar trâmite</Button>
              </Group>
            )}
            <Card withBorder padding="lg">
              {!p.events.length ? <Text c="dimmed" ta="center" fz="sm">Nenhum trâmite. Registre protocolos, exigências do órgão, respostas, vistorias e publicações.</Text> : (
                <Paged items={p.events} noun={['trâmite', 'trâmites']}>{(rows) => (
                <Timeline bulletSize={14} lineWidth={2}>
                  {rows.map((e) => (
                    <Timeline.Item
                      key={e.id} color={EVENT_COLORS[e.kind]}
                      title={
                        <Group justify="space-between" wrap="nowrap">
                          <Text fw={600} fz="sm">{PROCESS_EVENT_LABELS[e.kind]} · {formatDay(e.date)}{e.protocolNumber && ` · nº ${e.protocolNumber}`}</Text>
                          {writable && (
                            <Menu position="bottom-end" withinPortal>
                              <Menu.Target><ActionIcon variant="subtle" size="sm" aria-label="Ações do trâmite"><IconDots size={14} /></ActionIcon></Menu.Target>
                              <Menu.Dropdown>
                                <Menu.Item leftSection={<IconPencil size={14} />} onClick={() => setEventModal({ open: true, event: e })}>Editar</Menu.Item>
                                <Menu.Item color="red" leftSection={<IconTrash size={14} />} onClick={() => mutate.mutate({ method: 'delete', path: `/processes/${id}/events/${e.id}`, success: 'Trâmite removido' })}>Remover</Menu.Item>
                              </Menu.Dropdown>
                            </Menu>
                          )}
                        </Group>
                      }
                    >
                      <Text fz="sm" style={{ whiteSpace: 'pre-wrap' }}>{e.description}</Text>
                      {e.responseDueDate && (
                        <Text fz="xs" c={p.status === 'REQUIREMENTS' && late(e.responseDueDate) ? 'red' : 'orange.7'} fw={600}>Responder até {formatDay(e.responseDueDate)}</Text>
                      )}
                      <Text fz="xs" c="dimmed">{e.createdBy?.name}</Text>
                    </Timeline.Item>
                  ))}
                </Timeline>
                )}</Paged>
              )}
            </Card>
          </Stack>
        </Tabs.Panel>

        {/* ── Licenças ── */}
        <Tabs.Panel value="licencas">
          <Stack>
            {writable && (
              <Group justify="flex-end">
                <Button leftSection={<IconPlus size={16} />} onClick={() => setLicenseModal(true)}>Registrar licença emitida</Button>
              </Group>
            )}
            <Card withBorder padding={0}>
              {!p.licenses.length ? <Text c="dimmed" ta="center" py="lg" fz="sm">Nenhuma licença emitida neste processo.</Text> : (
                <Paged items={p.licenses} noun={['licença', 'licenças']} p="md">{(rows) => (
                <Table verticalSpacing="sm" highlightOnHover>
                  <Table.Tbody>
                    {rows.map((l) => (
                      <Table.Tr key={l.id} {...clickableRow(() => setOpenLicense(l.id))}>
                        <Table.Td><Text fz="sm" fw={600}>{l.number}</Text><Text fz="xs" c="dimmed">{l.licenseType?.name}</Text></Table.Td>
                        <Table.Td><LicenseStateBadge license={l} /></Table.Td>
                        <Table.Td><Text fz="sm">{l.expiresAt ? `Validade ${formatDay(l.expiresAt)}` : 'Sem validade'}</Text><RenewalText license={l} /></Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
                )}</Paged>
              )}
            </Card>
          </Stack>
        </Tabs.Panel>

        {can('documents.read') && (
          <Tabs.Panel value="documentos"><DocumentsPanel enterpriseId={p.enterprise.id} processId={p.id} /></Tabs.Panel>
        )}
        {can('audit.read') && (
          <Tabs.Panel value="historico"><Card withBorder padding="lg"><AuditTimeline entityType="process" entityId={p.id} /></Card></Tabs.Panel>
        )}
      </Tabs>

      <ProcessFormModal opened={editing} onClose={() => setEditing(false)} process={p} onSaved={apply} />
      <EventModal
        opened={eventModal.open} event={eventModal.event} status={p.status} onClose={() => setEventModal({ open: false, event: null })}
        onSave={(body) => mutate.mutateAsync({
          method: eventModal.event ? 'patch' : 'post',
          path: eventModal.event ? `/processes/${id}/events/${eventModal.event.id}` : `/processes/${id}/events`,
          body, success: eventModal.event ? 'Trâmite atualizado' : 'Trâmite registrado',
        })}
      />
      <StageModal
        opened={stageModal.open} stage={stageModal.stage} onClose={() => setStageModal({ open: false, stage: null })}
        onSave={(body) => mutate.mutateAsync({ method: 'patch', path: `/processes/${id}/stages/${stageModal.stage!.id}`, body, success: 'Etapa atualizada' })}
      />
      <LicenseFormModal
        opened={licenseModal} onClose={() => setLicenseModal(false)} enterpriseId={p.enterprise.id}
        process={{ id: p.id, status: p.status, licenseTypeId: p.licenseTypeId, agencyId: p.agencyId }}
        onSaved={() => queryClient.invalidateQueries({ queryKey: ['processes', 'detail', id] })}
      />
      <LicenseDrawer licenseId={openLicense} onClose={() => setOpenLicense(null)} onOpen={setOpenLicense} />
    </>
  );
}

function EventModal({ opened, event, status, onClose, onSave }: {
  opened: boolean; event: ProcessEvent | null; status: ProcessStatus; onClose: () => void; onSave: (body: Record<string, unknown>) => Promise<unknown>;
}) {
  const [form, setForm] = useState({ kind: 'PROTOCOL' as ProcessEventKind, date: today(), protocolNumber: '', description: '', responseDueDate: '', processStatus: '' });
  const [lastKey, setLastKey] = useState<string | null>(null);
  const key = opened ? event?.id ?? 'new' : null;
  if (key !== lastKey) {
    setLastKey(key);
    if (opened) {
      setForm(event
        ? { kind: event.kind, date: event.date.slice(0, 10), protocolNumber: event.protocolNumber ?? '', description: event.description, responseDueDate: event.responseDueDate?.slice(0, 10) ?? '', processStatus: '' }
        : { kind: 'PROTOCOL', date: today(), protocolNumber: '', description: '', responseDueDate: '', processStatus: SUGGESTED_STATUS.PROTOCOL !== status ? SUGGESTED_STATUS.PROTOCOL! : '' });
    }
  }
  const [saving, setSaving] = useState(false);
  const setKind = (kind: ProcessEventKind) => {
    const suggested = SUGGESTED_STATUS[kind];
    setForm((f) => ({ ...f, kind, processStatus: event ? '' : suggested && suggested !== status && isOpenProcess(status) ? suggested : '' }));
  };
  const submit = async () => {
    setSaving(true);
    try {
      await onSave({
        kind: form.kind, date: form.date, protocolNumber: form.protocolNumber.trim() || null, description: form.description.trim(),
        responseDueDate: form.kind === 'AGENCY_REQUEST' && form.responseDueDate ? form.responseDueDate : null,
        ...(!event && form.processStatus ? { processStatus: form.processStatus } : {}),
      });
      onClose();
    } catch { /* erro já notificado */ } finally {
      setSaving(false);
    }
  };
  return (
    <Modal opened={opened} onClose={onClose} title={event ? 'Editar trâmite' : 'Registrar trâmite'}>
      <Stack>
        <SimpleGrid cols={2}>
          <Select label="Tipo" allowDeselect={false} data={PROCESS_EVENT_KINDS.map((k) => ({ value: k, label: PROCESS_EVENT_LABELS[k] }))} value={form.kind} onChange={(v) => v && setKind(v as ProcessEventKind)} />
          <TextInput type="date" label="Data" withAsterisk value={form.date} onChange={(e) => setForm({ ...form, date: e.currentTarget.value })} />
        </SimpleGrid>
        <TextInput label="Nº do protocolo / ofício" maxLength={80} value={form.protocolNumber} onChange={(e) => setForm({ ...form, protocolNumber: e.currentTarget.value })} />
        <Textarea
          label="Descrição" withAsterisk autosize minRows={3} maxLength={4000} data-autofocus
          placeholder={form.kind === 'AGENCY_REQUEST' ? 'O que o órgão pediu' : 'O que foi feito'}
          value={form.description} onChange={(e) => setForm({ ...form, description: e.currentTarget.value })}
        />
        {form.kind === 'AGENCY_REQUEST' && (
          <TextInput type="date" label="Prazo para responder" value={form.responseDueDate} onChange={(e) => setForm({ ...form, responseDueDate: e.currentTarget.value })} />
        )}
        {!event && (
          <Select
            label="Atualizar a situação do processo para" clearable placeholder={`Manter: ${PROCESS_STATUS_LABELS[status]}`}
            data={PROCESS_STATUSES.filter((s) => s !== status).map((s) => ({ value: s, label: PROCESS_STATUS_LABELS[s] }))}
            value={form.processStatus || null} onChange={(v) => setForm({ ...form, processStatus: v ?? '' })}
          />
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancelar</Button>
          <Button onClick={submit} loading={saving} disabled={form.description.trim().length < 2 || !form.date}>Salvar</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function StageModal({ opened, stage, onClose, onSave }: {
  opened: boolean; stage: ProcessStage | null; onClose: () => void; onSave: (body: Record<string, unknown>) => Promise<unknown>;
}) {
  const team = useTeamOptions(opened);
  const { can } = useAuth();
  const [form, setForm] = useState({ name: '', dueDate: '', responsibleUserId: null as string | null, notes: '' });
  const [lastKey, setLastKey] = useState<string | null>(null);
  const key = opened && stage ? stage.id : null;
  if (key !== lastKey) {
    setLastKey(key);
    if (stage) setForm({ name: stage.name, dueDate: stage.dueDate?.slice(0, 10) ?? '', responsibleUserId: stage.responsibleUserId, notes: stage.notes ?? '' });
  }
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      await onSave({ name: form.name.trim(), dueDate: form.dueDate || null, responsibleUserId: form.responsibleUserId, notes: form.notes.trim() || null });
      onClose();
    } catch { /* erro já notificado */ } finally {
      setSaving(false);
    }
  };
  return (
    <Modal opened={opened} onClose={onClose} title="Editar etapa">
      <Stack>
        <TextInput label="Etapa" withAsterisk maxLength={150} value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} />
        <SimpleGrid cols={2}>
          <TextInput type="date" label="Prazo" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.currentTarget.value })} />
          {can('users.read') && <Select label="Responsável" clearable searchable data={team} value={form.responsibleUserId} onChange={(v) => setForm({ ...form, responsibleUserId: v })} />}
        </SimpleGrid>
        <Textarea label="Observações" autosize minRows={2} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.currentTarget.value })} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancelar</Button>
          <Tooltip label="Informe o nome da etapa" disabled={form.name.trim().length >= 2}>
            <Button onClick={submit} loading={saving} disabled={form.name.trim().length < 2}>Salvar</Button>
          </Tooltip>
        </Group>
      </Stack>
    </Modal>
  );
}
