import { Center, Loader } from '@mantine/core';
import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { AppLayout } from './components/AppLayout';
import type { Permission } from './lib/shared';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { LoginPage } from './pages/auth/LoginPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { SignupPage } from './pages/auth/SignupPage';
import { ClientDetailPage } from './pages/clients/ClientDetailPage';
import { ClientFormPage } from './pages/clients/ClientFormPage';
import { ClientsPage } from './pages/clients/ClientsPage';
import { DashboardPage } from './pages/DashboardPage';
import { EditorPage } from './pages/editor/EditorPage';
import { EnterpriseDetailPage } from './pages/enterprises/EnterpriseDetailPage';
import { EnterpriseFormPage } from './pages/enterprises/EnterpriseFormPage';
import { EnterprisesPage } from './pages/enterprises/EnterprisesPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { DeleteAccountPage } from './pages/DeleteAccountPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { OrganizationsPage } from './pages/platform/OrganizationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { NotificationsPage } from './pages/notifications/NotificationsPage';
import { AgendaPage } from './pages/agenda/AgendaPage';
import { FinancePage } from './pages/finance/FinancePage';
import { InventoriesPage } from './pages/forest/InventoriesPage';
import { InventoryPage } from './pages/forest/InventoryPage';
import { TasksPage } from './pages/tasks/TasksPage';
import { BrandingPage } from './pages/settings/BrandingPage';
import { AreaTypesPage } from './pages/settings/AreaTypesPage';
import { DocumentCategoriesPage } from './pages/settings/DocumentCategoriesPage';
import { DocumentsPage } from './pages/documents/DocumentsPage';
import { LicensingPage } from './pages/licensing/LicensingPage';
import { ProcessDetailPage } from './pages/licensing/ProcessDetailPage';
import { LicensingSettingsPage } from './pages/settings/LicensingSettingsPage';
import { PlantGeneratorPage } from './pages/plants/PlantGeneratorPage';
import { SurveyDetailPage } from './pages/surveys/SurveyDetailPage';
import { SurveysPage } from './pages/surveys/SurveysPage';
import { UsersPage } from './pages/users/UsersPage';

function FullScreenLoader() {
  return (
    <Center h="100vh">
      <Loader />
    </Center>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'anonymous') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'authenticated') return <Navigate to="/" replace />;
  return <>{children}</>;
}

/** Bloqueia a rota se faltar permissão (a API também valida; isto só evita telas inúteis). */
function Guard({ permissions = [], platform, children }: { permissions?: Permission[]; platform?: boolean; children: ReactNode }) {
  const { can, me } = useAuth();
  if (platform && !me?.user.isPlatformAdmin) return <NotFoundPage />;
  if (!can(...permissions)) return <NotFoundPage />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
      <Route path="/cadastro" element={<PublicOnly><SignupPage /></PublicOnly>} />
      <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
      <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
      <Route path="/privacidade" element={<PrivacyPage />} />
      <Route path="/excluir-conta" element={<DeleteAccountPage />} />

      {/* Editor geográfico em tela cheia (fora do layout com menu lateral) */}
      <Route path="/empreendimentos/:id/editor" element={<RequireAuth><Guard permissions={['enterprises.read']}><EditorPage /></Guard></RequireAuth>} />

      <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
        <Route index element={<DashboardPage />} />
        <Route path="clientes" element={<Guard permissions={['clients.read']}><ClientsPage /></Guard>} />
        <Route path="clientes/novo" element={<Guard permissions={['clients.write']}><ClientFormPage /></Guard>} />
        <Route path="clientes/:id" element={<Guard permissions={['clients.read']}><ClientDetailPage /></Guard>} />
        <Route path="clientes/:id/editar" element={<Guard permissions={['clients.write']}><ClientFormPage /></Guard>} />
        <Route path="empreendimentos" element={<Guard permissions={['enterprises.read']}><EnterprisesPage /></Guard>} />
        <Route path="empreendimentos/novo" element={<Guard permissions={['enterprises.write']}><EnterpriseFormPage /></Guard>} />
        <Route path="empreendimentos/:id" element={<Guard permissions={['enterprises.read']}><EnterpriseDetailPage /></Guard>} />
        <Route path="empreendimentos/:id/editar" element={<Guard permissions={['enterprises.write']}><EnterpriseFormPage /></Guard>} />
        <Route path="empreendimentos/:id/plantas/nova" element={<Guard permissions={['enterprises.read', 'plants.issue']}><PlantGeneratorPage /></Guard>} />
        <Route path="levantamentos" element={<Guard permissions={['surveys.review']}><SurveysPage /></Guard>} />
        <Route path="levantamentos/:id" element={<Guard permissions={['surveys.collect']}><SurveyDetailPage /></Guard>} />
        <Route path="documentos" element={<Guard permissions={['documents.read']}><DocumentsPage /></Guard>} />
        <Route path="licenciamento" element={<Guard permissions={['processes.read']}><LicensingPage /></Guard>} />
        <Route path="licenciamento/processos/:id" element={<Guard permissions={['processes.read']}><ProcessDetailPage /></Guard>} />
        <Route path="configuracoes/licenciamento" element={<Guard permissions={['licensing.configure']}><LicensingSettingsPage /></Guard>} />
        <Route path="configuracoes/categorias-de-documento" element={<Guard permissions={['documents.categories']}><DocumentCategoriesPage /></Guard>} />
        <Route path="configuracoes/tipos-de-area" element={<Guard permissions={['area_types.manage']}><AreaTypesPage /></Guard>} />
        <Route path="configuracoes/identidade-visual" element={<Guard permissions={['organization.manage']}><BrandingPage /></Guard>} />
        <Route path="usuarios" element={<Guard permissions={['users.read']}><UsersPage /></Guard>} />
        <Route path="plataforma/organizacoes" element={<Guard platform><OrganizationsPage /></Guard>} />
        <Route path="perfil" element={<ProfilePage />} />
        <Route path="notificacoes" element={<NotificationsPage />} />
        <Route path="agenda" element={<AgendaPage />} />
        <Route path="tarefas" element={<Guard permissions={['tasks.write']}><TasksPage /></Guard>} />
        <Route path="financeiro" element={<Guard permissions={['finance.read']}><FinancePage /></Guard>} />
        <Route path="inventarios" element={<Guard permissions={['forest.read']}><InventoriesPage /></Guard>} />
        <Route path="inventarios/:id" element={<Guard permissions={['forest.read']}><InventoryPage /></Guard>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
