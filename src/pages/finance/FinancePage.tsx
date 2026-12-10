import { ActionIcon, Badge, Button, Card, Group, SimpleGrid, Stack, Tabs, Text, TextInput, Title } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconArrowDownLeft, IconArrowUpRight, IconCheck, IconPencil, IconPlus, IconReceipt, IconScale, IconSearch, IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import type { Cashflow, FinanceCategory, FinanceFlow, FinanceSummary, FlowSummary, InstallmentPage } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { EmptyState, LoadingBlock, PageHeader } from '../../components/common';
import { notifyError, notifySuccess } from '../../components/notify';
import { CashflowChart } from '../../finance/CashflowChart';
import { EntryDrawer } from '../../finance/EntryDrawer';
import { EntryModal } from '../../finance/EntryModal';
import { InstallmentList } from '../../finance/InstallmentList';
import { FINANCE_FLOW_HINTS, FINANCE_FLOW_LABELS, FINANCE_FLOWS, formatMoney } from '../../lib/shared';
import { ListPager } from '../../components/ListPager';
import { usePaging } from '../../lib/paging';
import { Paged } from '../../components/ListPager';

const TABS: Array<{ value: string; label: string; flow?: FinanceFlow }> = [
  { value: 'visao', label: 'Visão geral' },
  { value: 'receber', label: 'A receber', flow: 'RECEIVABLE' },
  { value: 'pagar', label: 'A pagar', flow: 'PAYABLE' },
  { value: 'taxas', label: 'Taxas e guias de clientes', flow: 'CLIENT_FEE' },
  { value: 'categorias', label: 'Categorias' },
];

const SITUATIONS = [
  { value: 'open', label: 'Em aberto' },
  { value: 'overdue', label: 'Vencidas' },
  { value: 'week', label: 'Próximos 7 dias' },
  { value: 'month', label: 'Este mês' },
  { value: 'paid', label: 'Pagas' },
  { value: 'all', label: 'Todas' },
] as const;

/** Financeiro do escritório (US91–US96): contas a receber e a pagar, taxas/guias pagas pelos clientes, baixas e fluxo de caixa. */
export function FinancePage() {
  const { can } = useAuth();
  const write = can('finance.write');
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.value === params.get('aba'))?.value ?? 'visao';
  const flow = TABS.find((t) => t.value === tab)?.flow;
  const entryId = params.get('lancamento');
  const [creating, setCreating] = useState(false);

  const set = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) (v ? p.set(k, v) : p.delete(k));
    setParams(p, { replace: true });
  };
  const open = (id: string) => set({ lancamento: id });

  return (
    <>
      <PageHeader
        title="Financeiro"
        description="Honorários a receber, despesas do escritório e as taxas e guias que os clientes pagam aos órgãos, com parcelas, baixas e avisos de vencimento."
        actions={write && <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Novo lançamento</Button>}
      />
      <Tabs value={tab} onChange={(v) => set({ aba: v === 'visao' ? null : v, situacao: null })} mb="md" keepMounted={false}>
        <Tabs.List>
          {TABS.filter((t) => t.value !== 'categorias' || write).map((t) => <Tabs.Tab key={t.value} value={t.value}>{t.label}</Tabs.Tab>)}
        </Tabs.List>
      </Tabs>
      {tab === 'visao' && <Overview onOpen={open} onTab={(aba, situacao) => set({ aba, situacao })} />}
      {flow && <FlowPanel key={flow} flow={flow} onOpen={open} situation={params.get('situacao')} onSituation={(s) => set({ situacao: s === 'open' ? null : s })} />}
      {tab === 'categorias' && write && <CategoriesPanel />}
      <EntryModal opened={creating} flow={flow} onClose={() => setCreating(false)} onSaved={(e) => open(e.id)} />
      <EntryDrawer entryId={entryId} onClose={() => set({ lancamento: null })} />
    </>
  );
}

function Tile({ icon, label, value, children, onClick, tone }: { icon: ReactNode; label: string; value: string; children?: ReactNode; onClick?: () => void; tone?: string }) {
  return (
    <Card withBorder padding="md" className="finance-tile" component={onClick ? 'button' : 'div'} onClick={onClick} style={onClick ? { cursor: 'pointer', textAlign: 'left' } : undefined}>
      <Group gap={6} c="dimmed" mb={4}>{icon}<Text fz="sm" fw={600}>{label}</Text></Group>
      <Title order={3} c={tone}>{value}</Title>
      {children && <Stack gap={2} mt={4}>{children}</Stack>}
    </Card>
  );
}

function Owed({ s }: { s: FlowSummary }) {
  return (
    <>
      <Text fz="xs" c={s.overdue.amount > 0 ? 'red' : 'dimmed'} fw={s.overdue.amount > 0 ? 600 : undefined}>
        {s.overdue.count ? `${formatMoney(s.overdue.amount)} vencido (${s.overdue.count})` : 'Nada vencido'}
      </Text>
      <Text fz="xs" c="dimmed">{formatMoney(s.next7.amount)} nos próximos 7 dias</Text>
    </>
  );
}

function Overview({ onOpen, onTab }: { onOpen: (id: string) => void; onTab: (aba: string, situacao: string | null) => void }) {
  const summary = useQuery({ queryKey: ['finance', 'summary'], queryFn: () => api.get<FinanceSummary>('/finance/summary') });
  const cashflow = useQuery({ queryKey: ['finance', 'cashflow'], queryFn: () => api.get<Cashflow>('/finance/cashflow') });
  const overdue = useQuery({ queryKey: ['finance', 'installments', 'overview', 'overdue'], queryFn: () => api.get<InstallmentPage>('/finance/installments', { situation: 'overdue', pageSize: 10 }) });
  const week = useQuery({ queryKey: ['finance', 'installments', 'overview', 'week'], queryFn: () => api.get<InstallmentPage>('/finance/installments', { situation: 'week', pageSize: 10 }) });
  const s = summary.data;
  if (summary.isLoading || !s) return <LoadingBlock />;
  const monthLabel = new Date(`${s.month}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long' });

  return (
    <Stack>
      <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }}>
        <Tile icon={<IconArrowDownLeft size={16} />} label="A receber" value={formatMoney(s.RECEIVABLE.open.amount)} onClick={() => onTab('receber', null)}><Owed s={s.RECEIVABLE} /></Tile>
        <Tile icon={<IconArrowUpRight size={16} />} label="A pagar" value={formatMoney(s.PAYABLE.open.amount)} onClick={() => onTab('pagar', null)}><Owed s={s.PAYABLE} /></Tile>
        <Tile icon={<IconScale size={16} />} label={`Saldo de ${monthLabel}`} value={formatMoney(s.balance)} tone={s.balance < 0 ? 'red' : undefined}>
          <Text fz="xs" c="dimmed">Recebido {formatMoney(s.RECEIVABLE.settledThisMonth.amount)}</Text>
          <Text fz="xs" c="dimmed">Pago {formatMoney(s.PAYABLE.settledThisMonth.amount)}</Text>
        </Tile>
        <Tile icon={<IconReceipt size={16} />} label="Taxas e guias de clientes" value={formatMoney(s.CLIENT_FEE.open.amount)} onClick={() => onTab('taxas', null)}><Owed s={s.CLIENT_FEE} /></Tile>
      </SimpleGrid>

      <Card withBorder padding="md">
        <Group justify="space-between" mb="xs">
          <div>
            <Text fw={700}>Fluxo de caixa</Text>
            <Text fz="xs" c="dimmed">Entradas e saídas do escritório por mês. Taxas e guias pagas pelos clientes ficam fora do caixa.</Text>
          </div>
        </Group>
        {cashflow.data ? <CashflowChart months={cashflow.data.months} current={cashflow.data.current} /> : <LoadingBlock />}
      </Card>

      <SimpleGrid cols={{ base: 1, md: 2 }}>
        <Card withBorder padding="md">
          <Group justify="space-between" mb="xs">
            <Group gap="xs"><Text fw={700}>Vencidas</Text>{!!overdue.data?.total && <Badge color="red" variant="light">{overdue.data.total}</Badge>}</Group>
          </Group>
          {overdue.isLoading ? <LoadingBlock /> : overdue.data?.items.length ? <InstallmentList rows={overdue.data.items} onOpen={onOpen} showFlow /> : <EmptyState>Nenhuma parcela vencida.</EmptyState>}
          {(overdue.data?.total ?? 0) > 10 && <Text fz="xs" c="dimmed" mt="xs">… e mais {overdue.data!.total - 10}. Veja a situação “Vencidas” em cada aba.</Text>}
        </Card>
        <Card withBorder padding="md">
          <Group gap="xs" mb="xs"><Text fw={700}>Próximos 7 dias</Text>{!!week.data?.total && <Badge variant="light">{week.data.total}</Badge>}</Group>
          {week.isLoading ? <LoadingBlock /> : week.data?.items.length ? <InstallmentList rows={week.data.items} onOpen={onOpen} showFlow /> : <EmptyState>Nenhum vencimento nos próximos 7 dias.</EmptyState>}
          {(week.data?.total ?? 0) > 10 && <Text fz="xs" c="dimmed" mt="xs">… e mais {week.data!.total - 10}.</Text>}
        </Card>
      </SimpleGrid>
    </Stack>
  );
}

function FlowPanel({ flow, onOpen, situation: raw, onSituation }: { flow: FinanceFlow; onOpen: (id: string) => void; situation: string | null; onSituation: (s: string) => void }) {
  const situation = SITUATIONS.find((s) => s.value === raw)?.value ?? 'open';
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search.trim(), 300);
  const paging = usePaging();
  const { page, setPage, pageSize } = paging;
  const list = useQuery({
    queryKey: ['finance', 'installments', flow, situation, debounced, page, pageSize],
    queryFn: () => api.get<InstallmentPage>('/finance/installments', { flow, situation, q: debounced || undefined, page, pageSize }),
  });
  const paidLabel = flow === 'RECEIVABLE' ? 'Recebidas' : flow === 'CLIENT_FEE' ? 'Quitadas' : 'Pagas';

  return (
    <Card withBorder padding="md">
      <Text fz="sm" c="dimmed" mb="sm">{FINANCE_FLOW_HINTS[flow]}</Text>
      <Tabs value={situation} onChange={(v) => { setPage(1); onSituation(v ?? 'open'); }} mb="md" variant="pills">
        <Tabs.List>
          {SITUATIONS.map((s) => <Tabs.Tab key={s.value} value={s.value}>{s.value === 'paid' ? paidLabel : s.label}</Tabs.Tab>)}
        </Tabs.List>
      </Tabs>
      <Group justify="space-between" mb="sm" wrap="wrap">
        <TextInput placeholder="Buscar descrição, cliente, guia…" leftSection={<IconSearch size={16} />} value={search} onChange={(e) => { setSearch(e.currentTarget.value); setPage(1); }} w={320} />
        {list.data && (
          <Text fz="sm">
            {list.data.total} parcela(s) · <b>{formatMoney(situation === 'paid' ? list.data.totals.paidAmount : list.data.totals.amount)}</b>
          </Text>
        )}
      </Group>
      {list.isLoading ? <LoadingBlock /> : !list.data?.items.length ? (
        <EmptyState>
          {situation === 'open' && !debounced ? `Nada ${flow === 'PAYABLE' ? 'a pagar' : flow === 'RECEIVABLE' ? 'a receber' : 'pendente'}. Use “Novo lançamento” para registrar.` : 'Nenhuma parcela com estes filtros.'}
        </EmptyState>
      ) : <InstallmentList rows={list.data.items} onOpen={onOpen} />}
      <ListPager paging={paging} total={list.data?.total} noun={['parcela', 'parcelas']} />
    </Card>
  );
}

function CategoriesPanel() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['finance', 'categories'], queryFn: () => api.get<FinanceCategory[]>('/finance/categories') });
  const [adding, setAdding] = useState<Record<string, string>>({});
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const done = (msg: string) => { queryClient.invalidateQueries({ queryKey: ['finance', 'categories'] }); notifySuccess(msg); };
  const create = useMutation({
    mutationFn: (v: { flow: FinanceFlow; name: string }) => api.post('/finance/categories', v),
    onSuccess: (_, v) => { setAdding((a) => ({ ...a, [v.flow]: '' })); done('Categoria criada'); },
    onError: (e) => notifyError(e),
  });
  const update = useMutation({
    mutationFn: (v: { id: string; name: string }) => api.patch(`/finance/categories/${v.id}`, { name: v.name }),
    onSuccess: () => { setRenaming(null); done('Categoria renomeada'); },
    onError: (e) => notifyError(e),
  });
  const toggle = useMutation({
    mutationFn: (c: FinanceCategory) => api.post(`/finance/categories/${c.id}/${c.status === 'ACTIVE' ? 'deactivate' : 'activate'}`, {}),
    onSuccess: (_, c) => done(c.status === 'ACTIVE' ? 'Categoria desativada' : 'Categoria reativada'),
    onError: (e) => notifyError(e),
  });
  if (isLoading || !data) return <LoadingBlock />;

  return (
    <SimpleGrid cols={{ base: 1, md: 3 }}>
      {FINANCE_FLOWS.map((flow) => (
        <Card key={flow} withBorder padding="md">
          <Text fw={700} mb="xs">{FINANCE_FLOW_LABELS[flow]}</Text>
          <Paged items={data.filter((c) => c.flow === flow)} noun={['categoria', 'categorias']}>{(rows) => (
          <Stack gap={4}>
            {rows.map((c) => (
              <Group key={c.id} justify="space-between" wrap="nowrap" gap="xs">
                {renaming?.id === c.id ? (
                  <form style={{ flex: 1 }} onSubmit={(e) => { e.preventDefault(); if (renaming.name.trim().length >= 2) update.mutate(renaming); }}>
                    <TextInput size="xs" autoFocus value={renaming.name} onChange={(e) => setRenaming({ id: c.id, name: e.currentTarget.value })} onBlur={() => setRenaming(null)} onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)} />
                  </form>
                ) : (
                  <Text fz="sm" c={c.status === 'ACTIVE' ? undefined : 'dimmed'} td={c.status === 'ACTIVE' ? undefined : 'line-through'} style={{ flex: 1 }}>
                    {c.name}{c.entryCount ? <Text span fz="xs" c="dimmed"> · {c.entryCount}</Text> : null}
                  </Text>
                )}
                <Group gap={2} wrap="nowrap">
                  <ActionIcon variant="subtle" size="sm" aria-label={`Renomear ${c.name}`} onClick={() => setRenaming({ id: c.id, name: c.name })}><IconPencil size={14} /></ActionIcon>
                  <ActionIcon variant="subtle" size="sm" color={c.status === 'ACTIVE' ? 'gray' : 'green'} aria-label={`${c.status === 'ACTIVE' ? 'Desativar' : 'Reativar'} ${c.name}`} onClick={() => toggle.mutate(c)}>
                    {c.status === 'ACTIVE' ? <IconX size={14} /> : <IconCheck size={14} />}
                  </ActionIcon>
                </Group>
              </Group>
            ))}
          </Stack>
          )}</Paged>
          <form onSubmit={(e) => { e.preventDefault(); const name = (adding[flow] ?? '').trim(); if (name.length >= 2) create.mutate({ flow, name }); }}>
            <Group gap="xs" mt="sm" wrap="nowrap">
              <TextInput size="xs" placeholder="Nova categoria" aria-label={`Nova categoria — ${FINANCE_FLOW_LABELS[flow]}`} value={adding[flow] ?? ''} maxLength={80}
                onChange={(e) => { const v = e.currentTarget.value; setAdding((a) => ({ ...a, [flow]: v })); }} style={{ flex: 1 }} />
              <Button size="xs" type="submit" variant="light" disabled={(adding[flow] ?? '').trim().length < 2}>Adicionar</Button>
            </Group>
          </form>
        </Card>
      ))}
    </SimpleGrid>
  );
}
