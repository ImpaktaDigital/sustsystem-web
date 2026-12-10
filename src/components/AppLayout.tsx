import { AppShell, Avatar, Badge, Burger, Group, Menu, NavLink, ScrollArea, Stack, Text, UnstyledButton } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useDisclosure } from '@mantine/hooks';
import {
  IconBuildingCommunity, IconBuildingFactory2, IconChevronDown, IconLayoutDashboard, IconLogout, IconSwitchHorizontal,
  IconBell, IconCalendarDue, IconCash, IconCertificate, IconChecklist, IconDeviceMobile, IconFiles, IconFolders, IconBuildingBank, IconPalette, IconUserCircle, IconPolygon, IconTrees, IconUsers, IconUsersGroup,
} from '@tabler/icons-react';
import { useEffect, type ReactNode } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import type { Permission } from '../lib/shared';
import { Logo } from './Logo';
import { notifyError } from './notify';
import { NotificationBell } from '../notifications/NotificationBell';
import { listenPushMessages, renewPush } from '../notifications/push';
import { AccessibilityMenu } from '../a11y/AccessibilityMenu';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  permissions?: Permission[];
  platform?: boolean;
}

const NAV: NavItem[] = [
  { to: '/', label: 'Painel', icon: <IconLayoutDashboard size={18} /> },
  { to: '/agenda', label: 'Agenda', icon: <IconCalendarDue size={18} /> },
  { to: '/tarefas', label: 'Tarefas', icon: <IconChecklist size={18} />, permissions: ['tasks.write'] },
  { to: '/clientes', label: 'Clientes', icon: <IconBuildingCommunity size={18} />, permissions: ['clients.read'] },
  { to: '/empreendimentos', label: 'Empreendimentos', icon: <IconBuildingFactory2 size={18} />, permissions: ['enterprises.read'] },
  { to: '/levantamentos', label: 'Levantamentos', icon: <IconDeviceMobile size={18} />, permissions: ['surveys.review'] },
  { to: '/inventarios', label: 'Inventário florestal', icon: <IconTrees size={18} />, permissions: ['forest.read'] },
  { to: '/documentos', label: 'Documentos', icon: <IconFiles size={18} />, permissions: ['documents.read'] },
  { to: '/licenciamento', label: 'Licenciamento', icon: <IconCertificate size={18} />, permissions: ['processes.read'] },
  { to: '/financeiro', label: 'Financeiro', icon: <IconCash size={18} />, permissions: ['finance.read'] },
  { to: '/usuarios', label: 'Equipe e usuários', icon: <IconUsers size={18} />, permissions: ['users.read'] },
  { to: '/configuracoes/tipos-de-area', label: 'Tipos de área, símbolos e linhas', icon: <IconPolygon size={18} />, permissions: ['area_types.manage'] },
  { to: '/configuracoes/categorias-de-documento', label: 'Categorias de documento', icon: <IconFolders size={18} />, permissions: ['documents.categories'] },
  { to: '/configuracoes/licenciamento', label: 'Órgãos e tipos de licença', icon: <IconBuildingBank size={18} />, permissions: ['licensing.configure'] },
  { to: '/configuracoes/identidade-visual', label: 'Identidade visual', icon: <IconPalette size={18} />, permissions: ['organization.manage'] },
];

const PLATFORM_NAV: NavItem[] = [
  { to: '/plataforma/organizacoes', label: 'Organizações', icon: <IconUsersGroup size={18} />, platform: true },
];

const initials = (name: string) => name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

export function AppLayout() {
  const [opened, { toggle, close }] = useDisclosure();
  const { me, can, logout, switchOrganization } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Push: renova o vínculo deste navegador com a conta e atualiza o sino na hora em que um aviso chega.
  const userId = me?.user.id;
  useEffect(() => {
    if (!userId) return;
    void renewPush().catch(() => undefined);
    return listenPushMessages({
      onPush: () => void queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      onOpen: (link) => navigate(link),
    });
  }, [userId, queryClient, navigate]);
  // Levantamentos aguardando triagem (atualiza a cada minuto)
  const pendingSurveys = useQuery({
    queryKey: ['surveys-pending'],
    queryFn: () => api.get<{ pending: number }>('/surveys/pending-count'),
    enabled: !!me && can('surveys.review'),
    refetchInterval: 60_000,
  });
  if (!me) return null;

  const isActive = (to: string) => (to === '/' ? location.pathname === '/' : location.pathname.startsWith(to));
  const renderItem = (item: NavItem) => (
    <NavLink
      key={item.to}
      component={Link}
      to={item.to}
      label={item.label}
      leftSection={item.icon}
      rightSection={item.to === '/levantamentos' && pendingSurveys.data?.pending ? <Badge size="sm" circle color="orange">{pendingSurveys.data.pending}</Badge> : undefined}
      active={isActive(item.to)}
      aria-current={isActive(item.to) ? 'page' : undefined}
      onClick={close}
      variant="light"
      className="nav-item"
    />
  );

  const switchTo = async (id: string) => {
    try {
      await switchOrganization(id);
      navigate('/');
    } catch (e) {
      notifyError(e);
    }
  };

  return (
    <AppShell header={{ height: 64 }} navbar={{ width: 250, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding="lg">
      <a href="#conteudo" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById('conteudo')?.focus(); }}>Pular para o conteúdo</a>
      <AppShell.Header>
        <div className="brand-strip" />
        <Group h={61} px="md" justify="space-between" wrap="nowrap">
          <Group wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Abrir menu" />
            <Link to="/" aria-label="Ir para o painel" style={{ textDecoration: 'none', display: 'flex' }}><Logo /></Link>
          </Group>

          <Group gap="sm" wrap="nowrap">
          <AccessibilityMenu />
          <NotificationBell />
          <Menu position="bottom-end" width={260} withinPortal>
            <Menu.Target>
              <UnstyledButton aria-label="Menu do usuário">
                <Group gap="xs" wrap="nowrap">
                  <Avatar color="brand" variant="filled" radius="xl" size={34}>{initials(me.user.name)}</Avatar>
                  <Stack gap={0} visibleFrom="sm">
                    <Text fz="sm" fw={600} lh={1.2}>{me.user.name}</Text>
                    <Text fz="xs" c="dimmed" lh={1.2}>{me.organization.name}</Text>
                  </Stack>
                  <IconChevronDown size={14} />
                </Group>
              </UnstyledButton>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>{me.roleLabel}</Menu.Label>
              <Menu.Item component={Link} to="/perfil" leftSection={<IconUserCircle size={16} />}>Meu perfil</Menu.Item>
              <Menu.Item component={Link} to="/notificacoes" leftSection={<IconBell size={16} />}>Notificações</Menu.Item>
              {me.organizations.length > 1 && (
                <>
                  <Menu.Divider />
                  <Menu.Label>Trocar de organização</Menu.Label>
                  {me.organizations.map((o) => (
                    <Menu.Item
                      key={o.id}
                      leftSection={<IconSwitchHorizontal size={16} />}
                      disabled={o.id === me.organization.id}
                      onClick={() => switchTo(o.id)}
                    >
                      {o.name}
                    </Menu.Item>
                  ))}
                </>
              )}
              <Menu.Divider />
              <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={() => logout().then(() => navigate('/login'))}>
                Sair
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm" component="nav" aria-label="Menu principal">
        <AppShell.Section grow component={ScrollArea}>
          <Stack gap={4}>{NAV.filter((i) => can(...(i.permissions ?? []))).map(renderItem)}</Stack>
          {me.user.isPlatformAdmin && (
            <>
              <Text fz="xs" fw={700} c="dimmed" tt="uppercase" mt="lg" mb={4} px="sm">Plataforma</Text>
              <Stack gap={4}>{PLATFORM_NAV.map(renderItem)}</Stack>
            </>
          )}
        </AppShell.Section>
        <AppShell.Section>
          <Text fz="xs" fw={600} px="sm" c="var(--brand-text)">{me.organization.name}</Text>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main id="conteudo" tabIndex={-1}>
        <Outlet />
      </AppShell.Main>
    </AppShell>
  );
}
