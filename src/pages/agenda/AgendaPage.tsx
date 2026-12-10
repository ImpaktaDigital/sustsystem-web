import { ActionIcon, Badge, Button, Card, Group, MultiSelect, SegmentedControl, SimpleGrid, Stack, Text, Title, Tooltip, UnstyledButton } from '@mantine/core';
import { IconCalendarMonth, IconChevronLeft, IconChevronRight, IconList, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import type { Agenda, AgendaItem, DeadlineSource } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { EmptyState, LoadingBlock, PageHeader } from '../../components/common';
import { DEADLINE_SOURCES, DEADLINE_SOURCE_LABELS, dueText } from '../../lib/shared';
import { TaskModal } from '../tasks/TaskModal';
import { Paged } from '../../components/ListPager';

const SOURCE_COLORS: Record<DeadlineSource, string> = {
  license_renewal: 'grape', license_expiry: 'grape', document_expiry: 'cyan', document_due: 'cyan',
  process_deadline: 'indigo', stage_due: 'indigo', agency_request: 'orange', task_due: 'teal',
  receivable_due: 'green', payable_due: 'red', client_fee_due: 'yellow',
};

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const isoOf = (d: Date) => d.toISOString().slice(0, 10);
const shiftDays = (iso: string, days: number) => isoOf(new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000));
const todayIso = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10); // Brasília
const dayLabel = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
};

const BUCKETS: Array<{ key: string; label: string; color: string; test: (i: AgendaItem) => boolean }> = [
  { key: 'overdue', label: 'Vencidos', color: 'red', test: (i) => i.daysLeft < 0 },
  { key: 'today', label: 'Hoje', color: 'orange', test: (i) => i.daysLeft === 0 },
  { key: 'week', label: 'Próximos 7 dias', color: 'yellow', test: (i) => i.daysLeft > 0 && i.daysLeft <= 7 },
  { key: 'month', label: 'Próximos 30 dias', color: 'brand', test: (i) => i.daysLeft > 7 && i.daysLeft <= 30 },
  { key: 'later', label: 'Depois', color: 'gray', test: (i) => i.daysLeft > 30 },
];

/** Agenda unificada (US84–US86): vencimentos e prazos de licenças, documentos, processos, exigências e tarefas. */
export function AgendaPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const view = params.get('visao') === 'mes' ? 'month' : 'list';
  const mine = params.get('minhas') === '1';
  const [sources, setSources] = useState<DeadlineSource[]>([]);
  const [month, setMonth] = useState(() => todayIso().slice(0, 7));
  const [creating, setCreating] = useState(false);

  const range = useMemo(() => {
    if (view === 'list') return { from: shiftDays(todayIso(), -90), to: shiftDays(todayIso(), 120) };
    const [y, m] = month.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const last = new Date(Date.UTC(y, m, 0));
    return { from: isoOf(new Date(first.getTime() - first.getUTCDay() * 86_400_000)), to: isoOf(new Date(last.getTime() + (6 - last.getUTCDay()) * 86_400_000)) };
  }, [view, month]);

  const agenda = useQuery({
    queryKey: ['agenda', range, mine, sources],
    queryFn: () => api.get<Agenda>('/agenda', { ...range, mine: mine || undefined, sources: sources.length ? sources.join(',') : undefined }),
  });
  const set = (k: string, v: string | null) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
  };
  const items = agenda.data?.items ?? [];
  const ordered = BUCKETS.flatMap((b) => {
    const group = items.filter(b.test);
    return (b.key === 'overdue' ? [...group].reverse() : group).map((item) => ({ item, bucket: b.key }));
  });
  const bucketTotals = Object.fromEntries(BUCKETS.map((b) => [b.key, items.filter(b.test).length])) as Record<string, number>;

  return (
    <>
      <PageHeader
        title="Agenda"
        description="Todos os prazos em um só lugar: renovação e validade de licenças, documentos, processos, exigências do órgão e tarefas."
        actions={can('tasks.write') && <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>Nova tarefa</Button>}
      />
      {agenda.data && view === 'list' && (
        <SimpleGrid cols={{ base: 1, xs: 3 }} mb="md">
          <CountCard label="Vencidos" value={agenda.data.counts.overdue} color="red" />
          <CountCard label="Hoje" value={agenda.data.counts.today} color="orange" />
          <CountCard label="Próximos 7 dias" value={agenda.data.counts.week} color="yellow" />
        </SimpleGrid>
      )}
      <Card withBorder padding="md">
        <Group justify="space-between" mb="md" wrap="wrap">
          <Group gap="sm" wrap="wrap">
            <SegmentedControl
              value={view}
              onChange={(v) => set('visao', v === 'month' ? 'mes' : null)}
              data={[
                { value: 'list', label: <Group gap={6} wrap="nowrap"><IconList size={16} />Lista</Group> },
                { value: 'month', label: <Group gap={6} wrap="nowrap"><IconCalendarMonth size={16} />Mês</Group> },
              ]}
            />
            <SegmentedControl
              value={mine ? 'mine' : 'all'}
              onChange={(v) => set('minhas', v === 'mine' ? '1' : null)}
              data={[{ value: 'all', label: 'Todos' }, { value: 'mine', label: 'Sob minha responsabilidade' }]}
            />
          </Group>
          <MultiSelect
            placeholder={sources.length ? undefined : 'Todos os tipos de prazo'} clearable w={340} aria-label="Tipos de prazo"
            data={DEADLINE_SOURCES.map((s) => ({ value: s, label: DEADLINE_SOURCE_LABELS[s] }))}
            value={sources} onChange={(v) => setSources(v as DeadlineSource[])}
          />
        </Group>

        {agenda.isLoading ? <LoadingBlock /> : view === 'month' ? (
          <MonthGrid month={month} onMonth={setMonth} from={range.from} to={range.to} items={items} today={agenda.data?.today ?? todayIso()} onOpen={(i) => navigate(i.link)} />
        ) : !items.length ? (
          <EmptyState>Nenhum prazo entre {dayLabel(range.from)} e {dayLabel(range.to)}{mine ? ' sob sua responsabilidade' : ''}.</EmptyState>
        ) : (
          // Paginada em ordem (vencidos → hoje → próximos…), agrupando por situação dentro de cada página
          <Paged items={ordered} noun={['prazo', 'prazos']} resetOn={[mine, sources, range.from, range.to]}>{(rows) => (
          <Stack gap="lg">
            {BUCKETS.map((b) => {
              const group = rows.filter((r) => r.bucket === b.key).map((r) => r.item);
              if (!group.length) return null;
              return (
                <div key={b.key}>
                  <Group gap="xs" mb={6}>
                    <Title order={5}>{b.label}</Title>
                    <Badge color={b.color} variant="light">{bucketTotals[b.key]}</Badge>
                  </Group>
                  <Stack gap={0}>
                    {group.map((i) => (
                      <AgendaRow key={`${i.source}:${i.sourceId}`} item={i} today={agenda.data!.today} onOpen={() => navigate(i.link)} />
                    ))}
                  </Stack>
                </div>
              );
            })}
            <Text fz="xs" c="dimmed">Período: vencidos desde {dayLabel(range.from)} até {dayLabel(range.to)}. Use a visão “Mês” para outras datas.</Text>
          </Stack>
          )}</Paged>
        )}
      </Card>
      <TaskModal opened={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function CountCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <Card withBorder padding="sm">
      <Text fz="xs" c="dimmed" tt="uppercase" fw={700}>{label}</Text>
      <Text fz={26} fw={700} c={value ? color : 'dimmed'}>{value}</Text>
    </Card>
  );
}

function AgendaRow({ item, today, onOpen }: { item: AgendaItem; today: string; onOpen: () => void }) {
  const color = item.daysLeft < 0 ? 'red' : item.daysLeft === 0 ? 'orange' : item.daysLeft <= 7 ? 'yellow.8' : 'dimmed';
  return (
    <UnstyledButton onClick={onOpen} className="agenda-row">
      <Group wrap="nowrap" gap="md" align="flex-start">
        <div className="agenda-date">
          <Text fz="xs" c="dimmed" tt="uppercase" lh={1}>{WEEKDAYS[new Date(`${item.date}T00:00:00Z`).getUTCDay()]}</Text>
          <Text fw={700} fz="lg" lh={1.2}>{item.date.slice(8, 10)}/{item.date.slice(5, 7)}</Text>
          {item.date.slice(0, 4) !== today.slice(0, 4) && <Text fz="xs" c="dimmed" lh={1}>{item.date.slice(0, 4)}</Text>}
        </div>
        <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
          <Text fw={600} fz="sm" lineClamp={2}>{item.title}</Text>
          {item.context && <Text fz="xs" c="dimmed" lineClamp={1}>{item.context}</Text>}
          <Group gap={6}>
            <Badge size="sm" variant="light" color={SOURCE_COLORS[item.source]}>{DEADLINE_SOURCE_LABELS[item.source]}</Badge>
            {item.mine && <Badge size="sm" variant="outline" color="gray">Comigo</Badge>}
          </Group>
        </Stack>
        <Text fz="sm" fw={600} c={color} style={{ whiteSpace: 'nowrap' }}>{dueText(item.date, today)}</Text>
      </Group>
    </UnstyledButton>
  );
}

function MonthGrid({ month, onMonth, from, to, items, today, onOpen }: {
  month: string; onMonth: (m: string) => void; from: string; to: string; items: AgendaItem[]; today: string; onOpen: (i: AgendaItem) => void;
}) {
  const [y, m] = month.split('-').map(Number);
  const move = (delta: number) => {
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    onMonth(isoOf(d).slice(0, 7));
  };
  const days: string[] = [];
  for (let d = from; d <= to; d = shiftDays(d, 1)) days.push(d);
  const byDay = new Map<string, AgendaItem[]>();
  for (const i of items) byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]);

  return (
    <Stack gap="sm">
      <Group justify="space-between">
        <Group gap="xs">
          <ActionIcon variant="default" onClick={() => move(-1)} aria-label="Mês anterior"><IconChevronLeft size={16} /></ActionIcon>
          <ActionIcon variant="default" onClick={() => move(1)} aria-label="Próximo mês"><IconChevronRight size={16} /></ActionIcon>
          <Title order={4}>{MONTHS[m - 1][0].toUpperCase()}{MONTHS[m - 1].slice(1)} de {y}</Title>
        </Group>
        <Button variant="subtle" size="xs" onClick={() => onMonth(today.slice(0, 7))}>Hoje</Button>
      </Group>
      <div className="month-grid">
        {WEEKDAYS.map((w) => <Text key={w} fz="xs" fw={700} c="dimmed" tt="uppercase" ta="center">{w}</Text>)}
        {days.map((d) => {
          const list = byDay.get(d) ?? [];
          const outside = d.slice(0, 7) !== month;
          return (
            <div key={d} className="month-cell" data-outside={outside || undefined} data-today={d === today || undefined}>
              <Text fz="xs" fw={d === today ? 700 : 500} c={outside ? 'dimmed' : undefined}>{Number(d.slice(8, 10))}</Text>
              {list.slice(0, 3).map((i) => (
                <Tooltip key={`${i.source}:${i.sourceId}`} label={`${i.title}${i.context ? ` — ${i.context}` : ''}`} withinPortal multiline maw={320}>
                  <UnstyledButton className="month-chip" data-overdue={(i.date < today) || undefined} onClick={() => onOpen(i)} style={{ borderLeftColor: `var(--mantine-color-${SOURCE_COLORS[i.source]}-6)` }}>
                    <Text fz={11} lineClamp={1}>{i.title}</Text>
                  </UnstyledButton>
                </Tooltip>
              ))}
              {list.length > 3 && <Text fz={11} c="dimmed">+{list.length - 3}</Text>}
            </div>
          );
        })}
      </div>
    </Stack>
  );
}
