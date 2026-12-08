import { useSearchParams } from 'react-router-dom';
import type { DocumentSituation } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader } from '../../components/common';
import { DocumentDrawer } from '../../documents/DocumentDrawer';
import { DocumentsPanel } from '../../documents/DocumentsPanel';

const VALID: ReadonlyArray<DocumentSituation> = ['pending', 'review', 'overdue', 'expired', 'expiring'];

/** Todos os documentos visíveis ao usuário, com pendências e vencimentos (US22–US29). O filtro fica na URL (?situacao=). */
export function DocumentsPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const raw = params.get('situacao') as DocumentSituation | null;
  const situation = raw && VALID.includes(raw) ? raw : 'all';
  return (
    <>
      <PageHeader
        title="Documentos"
        description="Arquivos de clientes e empreendimentos, pendências, revisões e vencimentos."
      />
      <DocumentsPanel
        showOwner={can('clients.read') ? 'client' : 'enterprise'}
        situation={situation}
        onSituationChange={(s) => setParams(s === 'all' ? {} : { situacao: s }, { replace: true })}
      />
      {/* Link direto (notificações, agenda, tarefas): ?documento=<id> */}
      <DocumentDrawer
        documentId={params.get('documento')}
        onClose={() => { const p = new URLSearchParams(params); p.delete('documento'); setParams(p, { replace: true }); }}
      />
    </>
  );
}
