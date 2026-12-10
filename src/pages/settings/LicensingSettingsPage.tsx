import {
  ActionIcon, Button, Card, Group, Menu, Modal, NumberInput, Select, SimpleGrid, Stack, Table, Tabs, Text, Textarea, TextInput,
} from '@mantine/core';
import { IconDots, IconPencil, IconPlus, IconSearch, IconToggleLeft, IconToggleRight } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { Agency, LicenseType, RecordStatus } from '../../api/types';
import { LoadingBlock, PageHeader, StatusBadge } from '../../components/common';
import { notifyError, notifySuccess } from '../../components/notify';
import { AGENCY_SPHERE_LABELS, AGENCY_SPHERES, DEFAULT_RENEWAL_NOTICE_DAYS, type AgencySphere } from '../../lib/shared';
import { Paged } from '../../components/ListPager';

const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];

function useToggle(path: string, key: string, labels: [string, string]) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (item: { id: string; status: RecordStatus }) => api.post(`${path}/${item.id}/${item.status === 'ACTIVE' ? 'deactivate' : 'activate'}`),
    onSuccess: (_r, item) => {
      queryClient.invalidateQueries({ queryKey: [key] });
      notifySuccess(item.status === 'ACTIVE' ? labels[0] : labels[1]);
    },
    onError: (e) => notifyError(e),
  });
}

function RowMenu({ name, status, onEdit, onToggle }: { name: string; status: RecordStatus; onEdit: () => void; onToggle: () => void }) {
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target><ActionIcon variant="subtle" aria-label={`Ações para ${name}`}><IconDots size={16} /></ActionIcon></Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<IconPencil size={14} />} onClick={onEdit}>Editar</Menu.Item>
        <Menu.Item leftSection={status === 'ACTIVE' ? <IconToggleLeft size={14} /> : <IconToggleRight size={14} />} onClick={onToggle}>
          {status === 'ACTIVE' ? 'Desativar' : 'Reativar'}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

// ───────────── Órgãos ─────────────

function AgencyModal({ agency, opened, onClose }: { agency: Agency | null; opened: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const blank = { name: '', acronym: '', sphere: 'MUNICIPAL' as AgencySphere, state: null as string | null, city: '', website: '', notes: '' };
  const [form, setForm] = useState(blank);
  useEffect(() => {
    if (opened) setForm(agency ? { name: agency.name, acronym: agency.acronym, sphere: agency.sphere, state: agency.state, city: agency.city ?? '', website: agency.website ?? '', notes: agency.notes ?? '' } : blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, agency]);
  const save = useMutation({
    mutationFn: () => {
      const opt = (v: string) => v.trim() || (agency ? null : undefined);
      const body = { name: form.name.trim(), acronym: form.acronym.trim(), sphere: form.sphere, state: form.state ?? (agency ? null : undefined), city: opt(form.city), website: opt(form.website), notes: opt(form.notes) };
      return agency ? api.patch(`/environmental-agencies/${agency.id}`, body) : api.post('/environmental-agencies', body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['environmental-agencies'] });
      notifySuccess(agency ? 'Órgão atualizado' : 'Órgão cadastrado');
      onClose();
    },
    onError: (e) => notifyError(e),
  });
  return (
    <Modal opened={opened} onClose={onClose} title={agency ? 'Editar órgão' : 'Novo órgão'} size="lg">
      <Stack>
        <TextInput label="Nome" withAsterisk data-autofocus maxLength={200} value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} />
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <TextInput label="Sigla" withAsterisk maxLength={20} value={form.acronym} onChange={(e) => setForm({ ...form, acronym: e.currentTarget.value })} />
          <Select label="Esfera" allowDeselect={false} data={AGENCY_SPHERES.map((s) => ({ value: s, label: AGENCY_SPHERE_LABELS[s] }))} value={form.sphere} onChange={(v) => setForm({ ...form, sphere: (v ?? 'MUNICIPAL') as AgencySphere })} />
          <Select label="UF" clearable searchable data={UFS} value={form.state} onChange={(v) => setForm({ ...form, state: v })} />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label="Município" maxLength={120} value={form.city} onChange={(e) => setForm({ ...form, city: e.currentTarget.value })} />
          <TextInput label="Site" placeholder="https://" maxLength={300} value={form.website} onChange={(e) => setForm({ ...form, website: e.currentTarget.value })} />
        </SimpleGrid>
        <Textarea label="Observações" autosize minRows={2} maxLength={1000} placeholder="Ex.: sistema de protocolo, contatos" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.currentTarget.value })} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={form.name.trim().length < 2 || form.acronym.trim().length < 2}>Salvar</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function AgenciesTab() {
  const [editing, setEditing] = useState<Agency | null>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['environmental-agencies', 'all'], queryFn: () => api.get<Agency[]>('/environmental-agencies', { includeInactive: true }) });
  const toggle = useToggle('/environmental-agencies', 'environmental-agencies', ['Órgão desativado', 'Órgão reativado']);
  const term = search.trim().toLowerCase();
  const rows = (data ?? []).filter((a) => !term || `${a.acronym} ${a.name} ${a.state ?? ''} ${a.city ?? ''}`.toLowerCase().includes(term));
  return (
    <Stack>
      <Group justify="space-between">
        <TextInput placeholder="Buscar por sigla, nome ou UF" leftSection={<IconSearch size={16} />} value={search} onChange={(e) => setSearch(e.currentTarget.value)} w={320} />
        <Button leftSection={<IconPlus size={16} />} onClick={() => { setEditing(null); setOpen(true); }}>Novo órgão</Button>
      </Group>
      <Card withBorder padding={0}>
        {isLoading ? <LoadingBlock /> : (
          <Paged items={rows} noun={['órgão', 'órgãos']} p="md">{(rows) => (
          <Table.ScrollContainer minWidth={700}>
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr><Table.Th>Órgão</Table.Th><Table.Th>Esfera</Table.Th><Table.Th ta="right">Processos</Table.Th><Table.Th>Situação</Table.Th><Table.Th w={50} /></Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((a) => (
                  <Table.Tr key={a.id}>
                    <Table.Td><Text fz="sm" fw={600}>{a.acronym}</Text><Text fz="xs" c="dimmed">{a.name}</Text></Table.Td>
                    <Table.Td><Text fz="sm">{AGENCY_SPHERE_LABELS[a.sphere]}{a.state ? ` — ${a.city ? `${a.city}/` : ''}${a.state}` : ''}</Text></Table.Td>
                    <Table.Td ta="right"><Text fz="sm">{a.processCount ?? 0}</Text></Table.Td>
                    <Table.Td><StatusBadge status={a.status} /></Table.Td>
                    <Table.Td><RowMenu name={a.acronym} status={a.status} onEdit={() => { setEditing(a); setOpen(true); }} onToggle={() => toggle.mutate(a)} /></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          )}</Paged>
        )}
      </Card>
      <AgencyModal agency={editing} opened={open} onClose={() => setOpen(false)} />
    </Stack>
  );
}

// ───────────── Tipos de licença ─────────────

function TypeModal({ type, opened, onClose }: { type: LicenseType | null; opened: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const blank = { name: '', acronym: '', description: '', defaultValidityMonths: '' as number | '', renewalNoticeDays: '' as number | '', stages: '' };
  const [form, setForm] = useState(blank);
  useEffect(() => {
    if (opened) {
      setForm(type ? {
        name: type.name, acronym: type.acronym, description: type.description ?? '', defaultValidityMonths: type.defaultValidityMonths ?? '',
        renewalNoticeDays: type.renewalNoticeDays ?? '', stages: type.stageTemplate.join('\n'),
      } : blank);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, type]);
  const save = useMutation({
    mutationFn: () => {
      const num = (v: number | '') => (v === '' ? (type ? null : undefined) : v);
      const body = {
        name: form.name.trim(), acronym: form.acronym.trim(), description: form.description.trim() || (type ? null : undefined),
        defaultValidityMonths: num(form.defaultValidityMonths), renewalNoticeDays: num(form.renewalNoticeDays),
        stageTemplate: form.stages.split('\n').map((s) => s.trim()).filter(Boolean),
      };
      return type ? api.patch(`/license-types/${type.id}`, body) : api.post('/license-types', body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['license-types'] });
      notifySuccess(type ? 'Tipo atualizado' : 'Tipo cadastrado');
      onClose();
    },
    onError: (e) => notifyError(e),
  });
  const stageCount = form.stages.split('\n').filter((s) => s.trim()).length;
  return (
    <Modal opened={opened} onClose={onClose} title={type ? 'Editar tipo de licença' : 'Novo tipo de licença'} size="lg">
      <Stack>
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <TextInput label="Nome" withAsterisk data-autofocus maxLength={120} style={{ gridColumn: 'span 2' }} value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} />
          <TextInput label="Sigla" withAsterisk maxLength={12} value={form.acronym} onChange={(e) => setForm({ ...form, acronym: e.currentTarget.value })} />
        </SimpleGrid>
        <TextInput label="Descrição" maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.currentTarget.value })} />
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <NumberInput label="Validade típica (meses)" description="Sugerida ao registrar a licença" min={1} max={600} allowDecimal={false} value={form.defaultValidityMonths} onChange={(v) => setForm({ ...form, defaultValidityMonths: v === '' ? '' : Number(v) })} />
          <NumberInput label="Antecedência para renovar (dias)" description={`Vazio = ${DEFAULT_RENEWAL_NOTICE_DAYS} dias`} min={0} max={3650} allowDecimal={false} value={form.renewalNoticeDays} onChange={(v) => setForm({ ...form, renewalNoticeDays: v === '' ? '' : Number(v) })} />
        </SimpleGrid>
        <Textarea
          label={`Roteiro de etapas (${stageCount})`} description="Uma etapa por linha, na ordem. É copiado para cada novo processo deste tipo; no processo as etapas podem ser ajustadas."
          autosize minRows={6} maxRows={14} value={form.stages} onChange={(e) => setForm({ ...form, stages: e.currentTarget.value })}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={form.name.trim().length < 2 || !form.acronym.trim() || stageCount > 40}>Salvar</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function TypesTab() {
  const [editing, setEditing] = useState<LicenseType | null>(null);
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['license-types', 'all'], queryFn: () => api.get<LicenseType[]>('/license-types', { includeInactive: true }) });
  const toggle = useToggle('/license-types', 'license-types', ['Tipo desativado', 'Tipo reativado']);
  return (
    <Stack>
      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={16} />} onClick={() => { setEditing(null); setOpen(true); }}>Novo tipo</Button>
      </Group>
      <Card withBorder padding={0}>
        {isLoading ? <LoadingBlock /> : (
          <Paged items={data} noun={['tipo de licença', 'tipos de licença']} p="md">{(rows) => (
          <Table.ScrollContainer minWidth={760}>
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr><Table.Th>Tipo</Table.Th><Table.Th>Validade típica</Table.Th><Table.Th>Renovar com</Table.Th><Table.Th>Etapas</Table.Th><Table.Th>Situação</Table.Th><Table.Th w={50} /></Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((t) => (
                  <Table.Tr key={t.id}>
                    <Table.Td><Text fz="sm" fw={600}>{t.acronym} — {t.name}</Text><Text fz="xs" c="dimmed">{t.description}</Text></Table.Td>
                    <Table.Td><Text fz="sm">{t.defaultValidityMonths ? (t.defaultValidityMonths % 12 === 0 ? `${t.defaultValidityMonths / 12} anos` : `${t.defaultValidityMonths} meses`) : '—'}</Text></Table.Td>
                    <Table.Td><Text fz="sm">{t.renewalNoticeDays ?? DEFAULT_RENEWAL_NOTICE_DAYS} dias</Text></Table.Td>
                    <Table.Td><Text fz="sm">{t.stageTemplate.length}</Text></Table.Td>
                    <Table.Td><StatusBadge status={t.status} /></Table.Td>
                    <Table.Td><RowMenu name={t.name} status={t.status} onEdit={() => { setEditing(t); setOpen(true); }} onToggle={() => toggle.mutate(t)} /></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          )}</Paged>
        )}
      </Card>
      <TypeModal type={editing} opened={open} onClose={() => setOpen(false)} />
    </Stack>
  );
}

/** Órgãos ambientais e tipos de licença da organização (RF11, RF12). */
export function LicensingSettingsPage() {
  return (
    <>
      <PageHeader title="Órgãos e tipos de licença" description="Cadastros usados nos processos de licenciamento. Os tipos trazem o roteiro de etapas padrão de cada processo." />
      <Tabs defaultValue="tipos" keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="tipos">Tipos de licença</Tabs.Tab>
          <Tabs.Tab value="orgaos">Órgãos ambientais</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="tipos"><TypesTab /></Tabs.Panel>
        <Tabs.Panel value="orgaos"><AgenciesTab /></Tabs.Panel>
      </Tabs>
    </>
  );
}
