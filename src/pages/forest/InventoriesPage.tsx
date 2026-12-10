import { Badge, Button, Card, Group, SegmentedControl, Stack, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconPlus, IconSearch, IconTrees } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import type { ForestInventory, Paginated } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { EmptyState, LoadingBlock, PageHeader } from '../../components/common';
import { NewInventoryModal } from '../../forest/InventoryForm';
import { FOREST_PURPOSE_LABELS, formatNumber, INVENTORY_STATUS_LABELS, INVENTORY_STATUSES, SAMPLING_METHOD_LABELS, type InventoryStatus } from '../../lib/shared';
import { ListPager } from '../../components/ListPager';
import { usePaging } from '../../lib/paging';

export const STATUS_COLORS: Record<InventoryStatus, string> = { PLANNING: 'gray', FIELD: 'blue', ANALYSIS: 'orange', DONE: 'green' };

/** Inventários florestais (D26): lista com filtros e criação. */
export function InventoriesPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [debounced] = useDebouncedValue(q, 300);
  const [status, setStatus] = useState<string>('all');
  const paging = usePaging();
  const { page, setPage, pageSize } = paging;
  const [creating, setCreating] = useState(false);
  const listQ = useQuery({
    queryKey: ['forest', 'inventories', debounced, status, page, pageSize],
    queryFn: () => api.get<Paginated<ForestInventory>>('/forest/inventories', {
      q: debounced || undefined, page, pageSize,
      ...(status === 'archived' ? { archived: true } : status !== 'all' ? { status } : {}),
    }),
  });

  return (
    <>
      <PageHeader
        title="Inventário florestal"
        description="Parcelas e árvores medidas em campo (pelo app ou planilha), com a estatística da amostragem, a fitossociologia e o volume por espécie no formato exigido pelos órgãos."
        actions={can('forest.write') && <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Novo inventário</Button>}
      />
      <Group mb="md" gap="sm" wrap="wrap">
        <TextInput leftSection={<IconSearch size={16} />} placeholder="Buscar por título ou empreendimento" value={q} onChange={(e) => { setQ(e.currentTarget.value); setPage(1); }} w={320} />
        <SegmentedControl
          value={status} onChange={(v) => { setStatus(v); setPage(1); }}
          data={[{ value: 'all', label: 'Todos' }, ...INVENTORY_STATUSES.map((s) => ({ value: s, label: INVENTORY_STATUS_LABELS[s] })), { value: 'archived', label: 'Arquivados' }]}
        />
      </Group>
      {listQ.isLoading ? <LoadingBlock /> : !listQ.data?.items.length ? (
        <EmptyState>
          <Stack align="center" gap={6}>
            <IconTrees size={32} stroke={1.4} />
            <Text>Nenhum inventário {q || status !== 'all' ? 'encontrado' : 'ainda'}.</Text>
            {!q && status === 'all' && <Text fz="sm" c="dimmed">Crie um inventário, lance as parcelas no app de campo e acompanhe aqui o erro de amostragem.</Text>}
          </Stack>
        </EmptyState>
      ) : (
        <Stack gap="xs">
          {listQ.data.items.map((i) => (
            <Card key={i.id} withBorder padding="sm" component={Link} to={`/inventarios/${i.id}`} className="list-card">
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <div style={{ minWidth: 0 }}>
                  <Text fw={600} truncate>{i.title}</Text>
                  <Text fz="sm" c="dimmed" truncate>{i.enterprise.name}{i.enterprise.city ? ` · ${i.enterprise.city}/${i.enterprise.state}` : ''}</Text>
                  <Text fz="xs" c="dimmed" mt={2}>
                    {FOREST_PURPOSE_LABELS[i.purpose]} · {SAMPLING_METHOD_LABELS[i.method]} · {formatNumber(i.totalArea, 2)} ha
                    {i.method !== 'CENSUS' && ` · E ≤ ${formatNumber(i.targetError, 0)}% a ${i.confidence}%`}
                  </Text>
                </div>
                <Stack gap={4} align="flex-end" style={{ flexShrink: 0 }}>
                  <Badge color={i.archivedAt ? 'gray' : STATUS_COLORS[i.status]} variant="light">{i.archivedAt ? 'Arquivado' : INVENTORY_STATUS_LABELS[i.status]}</Badge>
                  <Text fz="xs" c="dimmed">{i.plotCount ?? 0} parcelas · {i.treeCount ?? 0} árvores</Text>
                </Stack>
              </Group>
            </Card>
          ))}
          <ListPager paging={paging} total={listQ.data?.total} noun={['inventário', 'inventários']} />
        </Stack>
      )}
      <NewInventoryModal opened={creating} onClose={() => setCreating(false)} onCreated={(i) => navigate(`/inventarios/${i.id}`)} />
    </>
  );
}
