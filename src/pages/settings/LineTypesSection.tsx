import { ActionIcon, Button, Card, ColorInput, Group, Menu, Modal, NumberInput, Select, Stack, Table, Text, Textarea, TextInput } from '@mantine/core';
import { IconDots, IconPencil, IconPlus, IconToggleLeft, IconToggleRight } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { LineStyle, LineType } from '../../api/types';
import { LoadingBlock, StatusBadge } from '../../components/common';
import { LineSample } from '../../components/LineSample';
import { notifyError, notifySuccess } from '../../components/notify';
import { LINE_STYLE_LABELS } from '../../lib/lineStyles';
import { Paged } from '../../components/ListPager';

const SWATCHES = ['#111827', '#78350f', '#a16207', '#0284c7', '#dc2626', '#1d4ed8', '#7c2d12', '#7c3aed', '#16a34a', '#db2777', '#f97316', '#64748b'];

interface FormState { name: string; color: string; style: LineStyle; width: number; description: string; sortOrder: number | '' }
const EMPTY: FormState = { name: '', color: '#78350f', style: 'SOLID', width: 2, description: '', sortOrder: '' };

function TypeModal({ type, opened, onClose }: { type: LineType | null; opened: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(EMPTY);
  useEffect(() => {
    if (opened) setForm(type ? { name: type.name, color: type.color, style: type.style, width: type.width, description: type.description ?? '', sortOrder: type.sortOrder } : EMPTY);
  }, [opened, type]);

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name.trim(), color: form.color, style: form.style, width: form.width,
        description: form.description.trim() || (type ? null : undefined), sortOrder: form.sortOrder === '' ? undefined : form.sortOrder,
      };
      return type ? api.patch(`/line-types/${type.id}`, body) : api.post('/line-types', body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['line-types'] });
      notifySuccess(type ? 'Tipo de linha atualizado' : 'Tipo de linha criado');
      onClose();
    },
    onError: (e) => notifyError(e),
  });

  const validColor = /^#[0-9a-fA-F]{6}$/.test(form.color);
  return (
    <Modal opened={opened} onClose={onClose} title={type ? 'Editar tipo de linha' : 'Novo tipo de linha'}>
      <Stack>
        <TextInput label="Nome" withAsterisk data-autofocus placeholder="Ex.: Cerca, adutora, transecto" value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} />
        <Group grow align="flex-start">
          <Select label="Traço" data={Object.entries(LINE_STYLE_LABELS).map(([value, label]) => ({ value, label }))} value={form.style} onChange={(v) => v && setForm({ ...form, style: v as LineStyle })} allowDeselect={false} />
          <NumberInput label="Espessura" description="1 (fina) a 8 (grossa)" min={1} max={8} value={form.width} onChange={(v) => setForm({ ...form, width: Math.min(8, Math.max(1, Number(v) || 1)) })} />
        </Group>
        <ColorInput label="Cor" withAsterisk format="hex" swatches={SWATCHES} value={form.color} onChange={(color) => setForm({ ...form, color })} error={!validColor && 'Cor no formato #RRGGBB'} />
        <Group gap="sm">
          <Text fz="sm" c="dimmed">Prévia:</Text>
          {validColor && <LineSample type={form} length={80} />}
        </Group>
        <Textarea label="Descrição" autosize minRows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.currentTarget.value })} />
        <NumberInput label="Ordem" description="Ordem na legenda (menor primeiro)" min={0} max={9999} value={form.sortOrder} onChange={(v) => setForm({ ...form, sortOrder: v === '' ? '' : Number(v) })} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={form.name.trim().length < 2 || !validColor}>Salvar</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** Tipos de linha (cor + traço + espessura), usados no editor, no app e na legenda da planta. */
export function LineTypesSection() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<LineType | null>(null);
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['line-types', 'all'], queryFn: () => api.get<LineType[]>('/line-types', { includeInactive: true }) });

  const toggle = useMutation({
    mutationFn: (t: LineType) => api.post(`/line-types/${t.id}/${t.status === 'ACTIVE' ? 'deactivate' : 'activate'}`),
    onSuccess: (_r, t) => {
      queryClient.invalidateQueries({ queryKey: ['line-types'] });
      notifySuccess(t.status === 'ACTIVE' ? 'Tipo desativado (linhas existentes são mantidas)' : 'Tipo reativado');
    },
    onError: (e) => notifyError(e),
  });

  return (
    <>
      <Group justify="flex-end" mb="sm">
        <Button leftSection={<IconPlus size={16} />} onClick={() => { setEditing(null); setOpen(true); }}>Novo tipo de linha</Button>
      </Group>
      <Card withBorder padding={0}>
        {isLoading ? <LoadingBlock /> : (
          <Paged items={data} noun={['tipo de linha', 'tipos de linha']} p="md">{(rows) => (
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr><Table.Th>Traço / tipo</Table.Th><Table.Th>Descrição</Table.Th><Table.Th ta="right">Linhas</Table.Th><Table.Th>Situação</Table.Th><Table.Th w={50} /></Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((t) => (
                  <Table.Tr key={t.id}>
                    <Table.Td>
                      <Group gap={10} wrap="nowrap">
                        <LineSample type={t} length={36} />
                        <div>
                          <Text fz="sm" fw={600}>{t.name}</Text>
                          <Text fz="xs" c="dimmed">{LINE_STYLE_LABELS[t.style]} · espessura {t.width}</Text>
                        </div>
                      </Group>
                    </Table.Td>
                    <Table.Td><Text fz="sm" c="dimmed">{t.description}</Text></Table.Td>
                    <Table.Td ta="right"><Text fz="sm">{t.lineCount ?? 0}</Text></Table.Td>
                    <Table.Td><StatusBadge status={t.status} /></Table.Td>
                    <Table.Td>
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target><ActionIcon variant="subtle" aria-label={`Ações para ${t.name}`}><IconDots size={16} /></ActionIcon></Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item leftSection={<IconPencil size={14} />} onClick={() => { setEditing(t); setOpen(true); }}>Editar</Menu.Item>
                          <Menu.Item leftSection={t.status === 'ACTIVE' ? <IconToggleLeft size={14} /> : <IconToggleRight size={14} />} onClick={() => toggle.mutate(t)}>
                            {t.status === 'ACTIVE' ? 'Desativar' : 'Reativar'}
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          )}</Paged>
        )}
      </Card>
      <TypeModal type={editing} opened={open} onClose={() => setOpen(false)} />
    </>
  );
}
