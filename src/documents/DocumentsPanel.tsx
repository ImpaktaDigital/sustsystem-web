import { Anchor, Button, Card, Chip, Group, Select, Stack, Switch, Table, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconFileText, IconPaperclip, IconPlus, IconSearch } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api/client';
import type { DocumentCategory, DocumentItem, DocumentSituation, DocumentSummary, Paginated } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, LoadingBlock } from '../components/common';
import { DOCUMENT_EXPIRING_DAYS } from '../lib/shared';
import { DocumentDrawer } from './DocumentDrawer';
import { DocumentFormModal } from './DocumentFormModal';
import { DocumentStatusBadge, DueText, ExpiryText } from './ui';
import { ListPager } from '../components/ListPager';
import { usePaging } from '../lib/paging';
import { clickableRow } from '../a11y/clickableRow';

const SITUATIONS: Array<{ value: DocumentSituation | 'all'; label: string; key: keyof DocumentSummary; color?: string }> = [
  { value: 'all', label: 'Todos', key: 'total' },
  { value: 'pending', label: 'Pendências', key: 'pending', color: 'yellow' },
  { value: 'overdue', label: 'Prazo vencido', key: 'overdue', color: 'red' },
  { value: 'review', label: 'Aguardando revisão', key: 'review', color: 'blue' },
  { value: 'expiring', label: `Vencendo (${DOCUMENT_EXPIRING_DAYS} dias)`, key: 'expiring', color: 'orange' },
  { value: 'expired', label: 'Vencidos', key: 'expired', color: 'red' },
];

interface Props {
  clientId?: string;
  enterpriseId?: string;
  processId?: string;
  licenseId?: string;
  /** Mostra cliente/empreendimento de cada documento (lista geral e lista do cliente). */
  showOwner?: 'client' | 'enterprise';
  situation?: DocumentSituation | 'all';
  onSituationChange?: (s: DocumentSituation | 'all') => void;
}

/** Lista de documentos com filtros de acompanhamento (pendências, revisão, prazos e validade). */
export function DocumentsPanel({ clientId, enterpriseId, processId, licenseId, showOwner, situation: controlled, onSituationChange }: Props) {
  const { can } = useAuth();
  const [localSituation, setLocalSituation] = useState<DocumentSituation | 'all'>('all');
  const situation = controlled ?? localSituation;
  const setSituation = (s: DocumentSituation | 'all') => { setPage(1); (onSituationChange ?? setLocalSituation)(s); };
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search.trim(), 300);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [archived, setArchived] = useState(false);
  const paging = usePaging();
  const { page, setPage, pageSize } = paging;
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const scope = { clientId, enterpriseId, processId, licenseId };
  const summaryQ = useQuery({
    queryKey: ['documents', 'summary', scope],
    queryFn: () => api.get<DocumentSummary>('/documents/summary', scope),
  });
  const categoriesQ = useQuery({ queryKey: ['document-categories'], queryFn: () => api.get<DocumentCategory[]>('/document-categories') });
  const listQ = useQuery({
    queryKey: ['documents', 'list', scope, situation, debounced, categoryId, archived, page, pageSize],
    queryFn: () => api.get<Paginated<DocumentItem>>('/documents', {
      ...scope, situation: situation === 'all' ? undefined : situation, q: debounced || undefined,
      categoryId: categoryId ?? undefined, archived: archived || undefined, page, pageSize,
    }),
    placeholderData: (prev) => prev,
  });

  const summary = summaryQ.data;
  const items = listQ.data?.items ?? [];

  return (
    <Stack>
      <Group justify="space-between" align="flex-end" gap="sm">
        <Chip.Group multiple={false} value={situation} onChange={(v) => setSituation(v as DocumentSituation | 'all')}>
          <Group gap={6}>
            {SITUATIONS.map((s) => {
              const n = summary?.[s.key];
              return (
                <Chip key={s.value} value={s.value} size="sm" color={s.color} variant="light" disabled={archived && s.value !== 'all'}>
                  {s.label}{n != null ? ` (${n})` : ''}
                </Chip>
              );
            })}
          </Group>
        </Chip.Group>
        {can('documents.write') && (
          <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Novo documento</Button>
        )}
      </Group>

      <Group gap="sm">
        <TextInput
          placeholder={showOwner ? 'Buscar por título, número, emissor, cliente…' : 'Buscar por título, número ou emissor'}
          leftSection={<IconSearch size={16} />} value={search} onChange={(e) => { setSearch(e.currentTarget.value); setPage(1); }}
          style={{ flex: 1, minWidth: 220 }}
        />
        <Select
          placeholder="Todas as categorias" clearable searchable w={260}
          data={(categoriesQ.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          value={categoryId} onChange={(v) => { setCategoryId(v); setPage(1); }}
        />
        <Switch label="Arquivados" checked={archived} onChange={(e) => { setArchived(e.currentTarget.checked); setSituation('all'); }} />
      </Group>

      <Card withBorder padding={0}>
        {listQ.isLoading ? <LoadingBlock /> : !items.length ? (
          <EmptyState>
            {archived ? 'Nenhum documento arquivado.'
              : situation !== 'all' || debounced || categoryId ? 'Nenhum documento com estes filtros.'
              : 'Nenhum documento cadastrado. Use "Novo documento" para enviar um arquivo ou registrar uma pendência.'}
          </EmptyState>
        ) : (
          <Table.ScrollContainer minWidth={760}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Documento</Table.Th>
                  {showOwner && <Table.Th>{showOwner === 'client' ? 'Cliente / empreendimento' : 'Empreendimento'}</Table.Th>}
                  <Table.Th>Categoria</Table.Th>
                  <Table.Th>Situação</Table.Th>
                  <Table.Th>Validade</Table.Th>
                  <Table.Th>Arquivo</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((d) => (
                  <Table.Tr key={d.id} {...clickableRow(() => setSelected(d.id))}>
                    <Table.Td>
                      <Group gap={8} wrap="nowrap">
                        <IconFileText size={18} color="var(--mantine-color-dimmed)" style={{ flexShrink: 0 }} />
                        <div>
                          <Anchor component="button" fz="sm" fw={600} ta="left" onClick={(e) => { e.stopPropagation(); setSelected(d.id); }}>{d.title}</Anchor>
                          <Text fz="xs" c="dimmed">{[d.number, d.issuer].filter(Boolean).join(' · ')}</Text>
                        </div>
                      </Group>
                    </Table.Td>
                    {showOwner && (
                      <Table.Td>
                        {showOwner === 'client' && <Text fz="sm">{d.client.tradeName || d.client.name}</Text>}
                        <Text fz={showOwner === 'client' ? 'xs' : 'sm'} c={showOwner === 'client' ? 'dimmed' : undefined}>{d.enterprise?.name ?? 'Documento do cliente'}</Text>
                      </Table.Td>
                    )}
                    <Table.Td><Text fz="sm">{d.category.name}</Text></Table.Td>
                    <Table.Td>
                      <DocumentStatusBadge status={d.status} />
                      <DueText doc={d} />
                      {d.responsible && <Text fz="xs" c="dimmed">{d.responsible.name}</Text>}
                    </Table.Td>
                    <Table.Td><ExpiryText value={d.expiresAt} /></Table.Td>
                    <Table.Td>
                      {d.currentFile ? (
                        <Group gap={4} wrap="nowrap"><IconPaperclip size={14} /><Text fz="xs">V{d.currentFile.version}</Text></Group>
                      ) : <Text fz="xs" c="dimmed">sem arquivo</Text>}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>
      <ListPager paging={paging} total={listQ.data?.total} noun={['documento', 'documentos']} />

      <DocumentFormModal opened={creating} onClose={() => setCreating(false)} clientId={clientId} enterpriseId={enterpriseId} processId={processId} licenseId={licenseId} onSaved={(d) => setSelected(d.id)} />
      <DocumentDrawer documentId={selected} onClose={() => setSelected(null)} />
    </Stack>
  );
}
