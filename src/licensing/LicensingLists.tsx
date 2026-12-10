import { Anchor, Button, Card, Chip, Group, Stack, Table, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { LicenseItem, LicenseSituation, LicensingSummary, Paginated, ProcessItem, ProcessSituation } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, LoadingBlock } from '../components/common';
import { daysUntil, ExpiryText, formatDay } from '../documents/ui';
import { isOpenProcess } from '../lib/shared';
import { LicenseDrawer } from './LicenseDrawer';
import { LicenseFormModal } from './LicenseFormModal';
import { ProcessFormModal } from './ProcessFormModal';
import { LicenseStateBadge, ProcessStatusBadge, RenewalText, StageProgress } from './ui';
import { ListPager } from '../components/ListPager';
import { usePaging } from '../lib/paging';
import { clickableRow } from '../a11y/clickableRow';

interface Scope {
  enterpriseId?: string;
  clientId?: string;
}

function useSummary(scope: Scope) {
  return useQuery({ queryKey: ['processes', 'summary', scope], queryFn: () => api.get<LicensingSummary>('/processes/summary', { ...scope }) });
}

function Chips<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: Array<{ value: T; label: string; n?: number; color?: string }> }) {
  return (
    <Chip.Group multiple={false} value={value} onChange={(v) => onChange(v as T)}>
      <Group gap={6}>
        {items.map((s) => (
          <Chip key={s.value} value={s.value} size="sm" color={s.color} variant="light">{s.label}{s.n != null ? ` (${s.n})` : ''}</Chip>
        ))}
      </Group>
    </Chip.Group>
  );
}

// ───────────── Processos ─────────────

export function ProcessesList({ scope = {}, showEnterprise, situation: controlled, onSituationChange }: {
  scope?: Scope; showEnterprise?: boolean; situation?: ProcessSituation | 'all'; onSituationChange?: (s: ProcessSituation | 'all') => void;
}) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [local, setLocal] = useState<ProcessSituation | 'all'>(scope.enterpriseId ? 'all' : 'open');
  const situation = controlled ?? local;
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search.trim(), 300);
  const paging = usePaging();
  const { page, setPage, pageSize } = paging;
  const [creating, setCreating] = useState(false);
  const summary = useSummary(scope).data;
  const listQ = useQuery({
    queryKey: ['processes', 'list', scope, situation, debounced, page, pageSize],
    queryFn: () => api.get<Paginated<ProcessItem>>('/processes', { ...scope, situation: situation === 'all' ? undefined : situation, q: debounced || undefined, page, pageSize }),
    placeholderData: (prev) => prev,
  });
  const items = listQ.data?.items ?? [];
  const setSituation = (s: ProcessSituation | 'all') => { setPage(1); (onSituationChange ?? setLocal)(s); };

  return (
    <Stack>
      <Group justify="space-between" align="flex-end" gap="sm">
        <Chips value={situation} onChange={setSituation} items={[
          { value: 'open', label: 'Em andamento', n: summary?.open },
          { value: 'requirements', label: 'Exigências do órgão', n: summary?.requirements, color: 'orange' },
          { value: 'overdue', label: 'Prazo vencido', n: summary?.overdue, color: 'red' },
          { value: 'closed', label: 'Encerrados' },
          { value: 'all', label: 'Todos' },
        ]} />
        {can('processes.write') && <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Novo processo</Button>}
      </Group>
      <TextInput
        placeholder={showEnterprise ? 'Buscar por título, número, empreendimento ou cliente' : 'Buscar por título ou número'}
        leftSection={<IconSearch size={16} />} value={search} onChange={(e) => { setSearch(e.currentTarget.value); setPage(1); }}
      />
      <Card withBorder padding={0}>
        {listQ.isLoading ? <LoadingBlock /> : !items.length ? (
          <EmptyState>{situation === 'all' && !debounced ? 'Nenhum processo de licenciamento. Use "Novo processo" para abrir o primeiro.' : 'Nenhum processo com estes filtros.'}</EmptyState>
        ) : (
          <Table.ScrollContainer minWidth={820}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Processo</Table.Th>
                  {showEnterprise && <Table.Th>Empreendimento</Table.Th>}
                  <Table.Th>Órgão</Table.Th>
                  <Table.Th>Situação</Table.Th>
                  <Table.Th>Etapas</Table.Th>
                  <Table.Th>Prazo</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((p) => {
                  const late = isOpenProcess(p.status) && p.deadline && daysUntil(p.deadline) < 0;
                  return (
                    <Table.Tr key={p.id} {...clickableRow(() => navigate(`/licenciamento/processos/${p.id}`))}>
                      <Table.Td>
                        <Anchor component={Link} to={`/licenciamento/processos/${p.id}`} fz="sm" fw={600} onClick={(e) => e.stopPropagation()}>{p.title}</Anchor>
                        <Text fz="xs" c="dimmed">{[p.licenseType?.acronym, p.processNumber && `nº ${p.processNumber}`].filter(Boolean).join(' · ')}</Text>
                      </Table.Td>
                      {showEnterprise && (
                        <Table.Td>
                          <Text fz="sm">{p.enterprise.name}</Text>
                          <Text fz="xs" c="dimmed">{p.client.tradeName || p.client.name}</Text>
                        </Table.Td>
                      )}
                      <Table.Td><Text fz="sm">{p.agency?.acronym ?? '—'}</Text></Table.Td>
                      <Table.Td>
                        <ProcessStatusBadge status={p.status} />
                        {p.responsible && <Text fz="xs" c="dimmed">{p.responsible.name}</Text>}
                      </Table.Td>
                      <Table.Td>
                        <StageProgress {...p.progress} />
                        {p.nextStage && isOpenProcess(p.status) && <Text fz="xs" c="dimmed" lineClamp={1} maw={220}>Próxima: {p.nextStage.name}</Text>}
                      </Table.Td>
                      <Table.Td>
                        {p.deadline ? <Text fz="sm" c={late ? 'red' : undefined} fw={late ? 600 : undefined}>{formatDay(p.deadline)}</Text> : <Text fz="sm" c="dimmed">—</Text>}
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>
      <ListPager paging={paging} total={listQ.data?.total} noun={['processo', 'processos']} />
      <ProcessFormModal opened={creating} onClose={() => setCreating(false)} enterpriseId={scope.enterpriseId} onSaved={(p) => navigate(`/licenciamento/processos/${p.id}`)} />
    </Stack>
  );
}

// ───────────── Licenças ─────────────

export function LicensesList({ scope = {}, showEnterprise, situation: controlled, onSituationChange, openId, onOpenChange }: {
  scope?: Scope; showEnterprise?: boolean; situation?: LicenseSituation | 'all'; onSituationChange?: (s: LicenseSituation | 'all') => void;
  /** Licença aberta na gaveta (controlada pela URL na página Licenciamento). */
  openId?: string | null; onOpenChange?: (id: string | null) => void;
}) {
  const { can } = useAuth();
  const [local, setLocal] = useState<LicenseSituation | 'all'>('all');
  const situation = controlled ?? local;
  const [localOpen, setLocalOpen] = useState<string | null>(null);
  const selected = openId !== undefined ? openId : localOpen;
  const setSelected = onOpenChange ?? setLocalOpen;
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search.trim(), 300);
  const paging = usePaging();
  const { page, setPage, pageSize } = paging;
  const [creating, setCreating] = useState(false);
  const summary = useSummary(scope).data;
  const listQ = useQuery({
    queryKey: ['licenses', 'list', scope, situation, debounced, page, pageSize],
    queryFn: () => api.get<Paginated<LicenseItem>>('/licenses', { ...scope, situation: situation === 'all' ? undefined : situation, q: debounced || undefined, page, pageSize }),
    placeholderData: (prev) => prev,
  });
  const items = listQ.data?.items ?? [];
  const setSituation = (s: LicenseSituation | 'all') => { setPage(1); (onSituationChange ?? setLocal)(s); };

  return (
    <Stack>
      <Group justify="space-between" align="flex-end" gap="sm">
        <Chips value={situation} onChange={setSituation} items={[
          { value: 'all', label: 'Todas' },
          { value: 'valid', label: 'Vigentes', n: summary?.licensesValid },
          { value: 'renewal', label: 'Renovação a requerer', n: summary?.licensesRenewal, color: 'orange' },
          { value: 'expired', label: 'Vencidas', n: summary?.licensesExpired, color: 'red' },
          { value: 'inactive', label: 'Substituídas / canceladas' },
        ]} />
        {can('processes.write') && scope.enterpriseId && (
          <Button variant="light" leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Cadastrar licença existente</Button>
        )}
      </Group>
      <TextInput
        placeholder={showEnterprise ? 'Buscar por número, empreendimento ou cliente' : 'Buscar por número'}
        leftSection={<IconSearch size={16} />} value={search} onChange={(e) => { setSearch(e.currentTarget.value); setPage(1); }}
      />
      <Card withBorder padding={0}>
        {listQ.isLoading ? <LoadingBlock /> : !items.length ? (
          <EmptyState>
            {situation === 'all' && !debounced
              ? scope.enterpriseId ? 'Nenhuma licença. Registre licenças emitidas pelos processos ou cadastre licenças anteriores.' : 'Nenhuma licença registrada. Licenças são registradas nos processos ou na aba Licenciamento do empreendimento.'
              : 'Nenhuma licença com estes filtros.'}
          </EmptyState>
        ) : (
          <Table.ScrollContainer minWidth={760}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Licença</Table.Th>
                  {showEnterprise && <Table.Th>Empreendimento</Table.Th>}
                  <Table.Th>Órgão</Table.Th>
                  <Table.Th>Situação</Table.Th>
                  <Table.Th>Validade</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((l) => (
                  <Table.Tr key={l.id} {...clickableRow(() => setSelected(l.id))}>
                    <Table.Td>
                      <Anchor component="button" fz="sm" fw={600} onClick={(e) => { e.stopPropagation(); setSelected(l.id); }}>{l.number}</Anchor>
                      <Text fz="xs" c="dimmed">{l.licenseType ? `${l.licenseType.acronym} — ${l.licenseType.name}` : ''}</Text>
                    </Table.Td>
                    {showEnterprise && (
                      <Table.Td>
                        <Text fz="sm">{l.enterprise.name}</Text>
                        <Text fz="xs" c="dimmed">{l.client.tradeName || l.client.name}</Text>
                      </Table.Td>
                    )}
                    <Table.Td><Text fz="sm">{l.agency?.acronym ?? '—'}</Text></Table.Td>
                    <Table.Td><LicenseStateBadge license={l} /></Table.Td>
                    <Table.Td><ExpiryText value={l.expiresAt} /><RenewalText license={l} /></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>
      <ListPager paging={paging} total={listQ.data?.total} noun={['licença', 'licenças']} />
      <LicenseDrawer licenseId={selected ?? null} onClose={() => setSelected(null)} onOpen={setSelected} />
      {scope.enterpriseId && (
        <LicenseFormModal opened={creating} onClose={() => setCreating(false)} enterpriseId={scope.enterpriseId} onSaved={(l) => setSelected(l.id)} />
      )}
    </Stack>
  );
}
