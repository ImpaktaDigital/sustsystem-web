import { ActionIcon, Button, Card, Group, Menu, Modal, NumberInput, Stack, Table, Text, Textarea, TextInput } from '@mantine/core';
import { IconDots, IconPencil, IconPlus, IconToggleLeft, IconToggleRight } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { DocumentCategory } from '../../api/types';
import { LoadingBlock, PageHeader, StatusBadge } from '../../components/common';
import { notifyError, notifySuccess } from '../../components/notify';
import { Paged } from '../../components/ListPager';

function CategoryModal({ category, opened, onClose }: { category: DocumentCategory | null; opened: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: '', description: '', sortOrder: '' as number | '' });
  useEffect(() => {
    if (opened) setForm(category ? { name: category.name, description: category.description ?? '', sortOrder: category.sortOrder } : { name: '', description: '', sortOrder: '' });
  }, [opened, category]);

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: form.name.trim(), description: form.description.trim() || (category ? null : undefined),
        sortOrder: form.sortOrder === '' ? undefined : form.sortOrder,
      };
      return category ? api.patch(`/document-categories/${category.id}`, body) : api.post('/document-categories', body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['document-categories'] });
      notifySuccess(category ? 'Categoria atualizada' : 'Categoria criada');
      onClose();
    },
    onError: (e) => notifyError(e),
  });

  return (
    <Modal opened={opened} onClose={onClose} title={category ? 'Editar categoria' : 'Nova categoria'}>
      <Stack>
        <TextInput label="Nome" withAsterisk data-autofocus maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} />
        <Textarea label="Descrição" description="Exemplos de documentos desta categoria" autosize minRows={2} maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.currentTarget.value })} />
        <NumberInput label="Ordem" description="Ordem nas listas (menor primeiro)" min={0} max={9999} value={form.sortOrder} onChange={(v) => setForm({ ...form, sortOrder: v === '' ? '' : Number(v) })} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={form.name.trim().length < 2}>Salvar</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/** Categorias de documento configuráveis da organização (RF14). */
export function DocumentCategoriesPage() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<DocumentCategory | null>(null);
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['document-categories', 'all'],
    queryFn: () => api.get<DocumentCategory[]>('/document-categories', { includeInactive: true }),
  });

  const toggle = useMutation({
    mutationFn: (c: DocumentCategory) => api.post(`/document-categories/${c.id}/${c.status === 'ACTIVE' ? 'deactivate' : 'activate'}`),
    onSuccess: (_r, c) => {
      queryClient.invalidateQueries({ queryKey: ['document-categories'] });
      notifySuccess(c.status === 'ACTIVE' ? 'Categoria desativada (documentos existentes são mantidos)' : 'Categoria reativada');
    },
    onError: (e) => notifyError(e),
  });

  return (
    <>
      <PageHeader
        title="Categorias de documento"
        description="Classificação dos documentos de clientes e empreendimentos. Categorias desativadas deixam de aparecer no cadastro."
        actions={<Button leftSection={<IconPlus size={16} />} onClick={() => { setEditing(null); setOpen(true); }}>Nova categoria</Button>}
      />
      <Card withBorder padding={0}>
        {isLoading ? <LoadingBlock /> : (
          <Paged items={data} noun={['categoria', 'categorias']} p="md">{(rows) => (
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr><Table.Th>Categoria</Table.Th><Table.Th>Descrição</Table.Th><Table.Th ta="right">Documentos</Table.Th><Table.Th>Situação</Table.Th><Table.Th w={50} /></Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((c) => (
                  <Table.Tr key={c.id}>
                    <Table.Td><Text fz="sm" fw={600}>{c.name}</Text></Table.Td>
                    <Table.Td><Text fz="sm" c="dimmed">{c.description}</Text></Table.Td>
                    <Table.Td ta="right"><Text fz="sm">{c.documentCount ?? 0}</Text></Table.Td>
                    <Table.Td><StatusBadge status={c.status} /></Table.Td>
                    <Table.Td>
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target><ActionIcon variant="subtle" aria-label={`Ações para ${c.name}`}><IconDots size={16} /></ActionIcon></Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item leftSection={<IconPencil size={14} />} onClick={() => { setEditing(c); setOpen(true); }}>Editar</Menu.Item>
                          <Menu.Item leftSection={c.status === 'ACTIVE' ? <IconToggleLeft size={14} /> : <IconToggleRight size={14} />} onClick={() => toggle.mutate(c)}>
                            {c.status === 'ACTIVE' ? 'Desativar' : 'Reativar'}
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
      <CategoryModal category={editing} opened={open} onClose={() => setOpen(false)} />
    </>
  );
}
