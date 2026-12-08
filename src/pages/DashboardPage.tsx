import { Anchor, Card, Group, SimpleGrid, Skeleton, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import {
  IconAlertTriangle, IconBuildingCommunity, IconChecklist, IconBuildingFactory2, IconCalendarDue, IconCertificate, IconFileCheck, IconHourglass, IconMapPin,
  IconRefresh, IconUsers,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { Agenda, DocumentSummary, EnterpriseFeatureCollection, LicensingSummary, Paginated, TaskCounts } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useBrand } from '../brand/BrandContext';
import { Logo } from '../components/Logo';
import { dueText } from '../lib/shared';
import { MapView } from '../map/MapView';

function StatCard({ label, value, icon, to, loading, color = 'brand' }: { color?: 'brand' | 'accent'; label: string; value?: number; icon: ReactNode; to: string; loading: boolean }) {
  return (
    <Card withBorder padding="lg" component={Link} to={to} className="stat-card" data-color={color} style={{ textDecoration: 'none' }}>
      <Group justify="space-between" wrap="nowrap">
        <div>
          <Text fz="xs" c="dimmed" tt="uppercase" fw={700}>{label}</Text>
          {loading ? <Skeleton h={34} w={60} mt={4} /> : <Text fz={30} fw={700} c="dark">{value ?? 0}</Text>}
        </div>
        <ThemeIcon size={48} radius="md" variant="light" color={color}>{icon}</ThemeIcon>
      </Group>
    </Card>
  );
}

const countQuery = (path: string, query?: Record<string, string>) => () =>
  api.get<Paginated<unknown>>(path, { pageSize: 1, ...query }).then((r) => r.total);

/** Painel inicial (seção 11.1): prazos e tarefas, licenciamento, documentos e mapa. Condicionantes entram com a Parte 9. */
export function DashboardPage() {
  const { me, can } = useAuth();
  const { logoUrl } = useBrand();
  const navigate = useNavigate();
  const clients = useQuery({ queryKey: ['clients', 'count'], queryFn: countQuery('/clients', { status: 'ACTIVE' }), enabled: can('clients.read') });
  const enterprises = useQuery({ queryKey: ['enterprises', 'count'], queryFn: countQuery('/enterprises', { status: 'ACTIVE' }), enabled: can('enterprises.read') });
  const users = useQuery({ queryKey: ['users', 'count'], queryFn: countQuery('/users', { status: 'ACTIVE' }), enabled: can('users.read') });
  const docs = useQuery({ queryKey: ['documents', 'summary', {}], queryFn: () => api.get<DocumentSummary>('/documents/summary'), enabled: can('documents.read') });
  const lic = useQuery({ queryKey: ['processes', 'summary', {}], queryFn: () => api.get<LicensingSummary>('/processes/summary'), enabled: can('processes.read') });
  const agenda = useQuery({ queryKey: ['agenda', 'dashboard'], queryFn: () => api.get<Agenda>('/agenda', { mine: true }) });
  const tasks = useQuery({ queryKey: ['tasks', 'counts'], queryFn: () => api.get<TaskCounts>('/tasks/counts'), enabled: can('tasks.write') });
  const geo = useQuery({
    queryKey: ['enterprises', 'geojson'],
    queryFn: () => api.get<EnterpriseFeatureCollection>('/enterprises/geojson'),
    enabled: can('enterprises.read'),
  });

  const points = (geo.data?.features ?? []).map((f) => ({
    id: f.properties.id,
    longitude: f.geometry.coordinates[0],
    latitude: f.geometry.coordinates[1],
    title: f.properties.name,
    subtitle: f.properties.clientName,
  }));

  return (
    <>
      <div className="hero">
        <div>
          <Title order={2} c="inherit">{`Olá, ${me?.user.name.split(' ')[0]}`}</Title>
          <Text fz="sm" mt={2} style={{ opacity: 0.9 }}>{me?.organization.name}</Text>
        </div>
        {logoUrl && <div className="hero-logo"><Logo plate /></div>}
      </div>
      <SimpleGrid cols={{ base: 1, sm: 3 }} mb="lg">
        {can('clients.read') && <StatCard label="Clientes ativos" value={clients.data} loading={clients.isLoading} icon={<IconBuildingCommunity />} to="/clientes" />}
        {can('enterprises.read') && (
          <StatCard
            label={can('enterprises.read_all') ? 'Empreendimentos ativos' : 'Meus empreendimentos'}
            value={enterprises.data}
            loading={enterprises.isLoading}
            icon={<IconBuildingFactory2 />}
            color="accent"
            to="/empreendimentos"
          />
        )}
        {can('users.read') && <StatCard label="Membros da equipe" value={users.data} loading={users.isLoading} icon={<IconUsers />} to="/usuarios" />}
      </SimpleGrid>

      <SimpleGrid cols={{ base: 1, md: 3 }} mb="lg">
        <Card withBorder padding="lg" className="dashboard-agenda">
          <Group justify="space-between" mb="sm">
            <Group gap="xs"><IconCalendarDue size={18} /><Title order={4}>Meus prazos</Title></Group>
            <Anchor component={Link} to="/agenda?minhas=1" fz="sm">Abrir agenda</Anchor>
          </Group>
          {agenda.isLoading ? <Skeleton h={120} /> : (() => {
            const upcoming = (agenda.data?.items ?? []).filter((i) => i.daysLeft <= 15).slice(0, 6);
            if (!upcoming.length) return <Text c="dimmed" fz="sm">Nenhum prazo sob sua responsabilidade vencido ou nos próximos 15 dias.</Text>;
            return (
              <Stack gap={6}>
                {upcoming.map((i) => (
                  <Group key={`${i.source}:${i.sourceId}`} justify="space-between" wrap="nowrap" gap="sm">
                    <Anchor component={Link} to={i.link} fz="sm" c="dark" lineClamp={1} style={{ minWidth: 0 }}>{i.title}{i.context ? <Text span c="dimmed" fz="xs">{` · ${i.context}`}</Text> : null}</Anchor>
                    <Text fz="sm" fw={600} c={i.daysLeft < 0 ? 'red' : i.daysLeft === 0 ? 'orange' : 'dimmed'} style={{ whiteSpace: 'nowrap' }}>{dueText(i.date, agenda.data!.today)}</Text>
                  </Group>
                ))}
              </Stack>
            );
          })()}
        </Card>
        {can('tasks.write') && (
          <StatCard
            label={tasks.data?.overdue ? 'Tarefas vencidas' : 'Minhas tarefas em aberto'}
            value={tasks.data?.overdue || tasks.data?.mine}
            loading={tasks.isLoading}
            icon={<IconChecklist />}
            color="accent"
            to={tasks.data?.overdue ? '/tarefas?situacao=overdue' : '/tarefas'}
          />
        )}
      </SimpleGrid>

      {can('processes.read') && (
        <SimpleGrid cols={{ base: 1, sm: 3 }} mb="lg">
          <StatCard label="Processos em andamento" value={lic.data?.open} loading={lic.isLoading} icon={<IconHourglass />} to="/licenciamento" />
          <StatCard label="Exigências do órgão" value={lic.data?.requirements} loading={lic.isLoading} icon={<IconCertificate />} color="accent" to="/licenciamento?situacao=requirements" />
          <StatCard
            label="Licenças: renovar ou vencidas"
            value={lic.data ? lic.data.licensesRenewal + lic.data.licensesExpired : undefined}
            loading={lic.isLoading}
            icon={<IconRefresh />}
            color="accent"
            to={lic.data?.licensesExpired ? '/licenciamento?aba=licencas&situacao=expired' : '/licenciamento?aba=licencas&situacao=renewal'}
          />
        </SimpleGrid>
      )}

      {can('documents.read') && (
        <SimpleGrid cols={{ base: 1, sm: 3 }} mb="lg">
          <StatCard label="Pendências de documentos" value={docs.data?.pending} loading={docs.isLoading} icon={<IconAlertTriangle />} color="accent" to="/documentos?situacao=pending" />
          <StatCard label="Aguardando revisão" value={docs.data?.review} loading={docs.isLoading} icon={<IconFileCheck />} to="/documentos?situacao=review" />
          <StatCard
            label="Vencendo em 30 dias"
            value={docs.data?.expiring}
            loading={docs.isLoading}
            icon={<IconCalendarDue />}
            color="accent"
            to="/documentos?situacao=expiring"
          />
        </SimpleGrid>
      )}

      {can('enterprises.read') && (
        <Card withBorder padding="lg">
          <Group gap="xs" mb="sm">
            <IconMapPin size={18} />
            <Title order={4}>Mapa de empreendimentos</Title>
            <Text fz="sm" c="dimmed">({points.length} com localização)</Text>
          </Group>
          <MapView height={440} points={points} onPointClick={(p) => navigate(`/empreendimentos/${p.id}`)} />
        </Card>
      )}
    </>
  );
}
