/**
 * Perfis e permissões.
 *
 * O documento (seção 3) recomenda permissões configuráveis, não presas a papéis fixos.
 * Nesta fase as permissões são granulares e os papéis são apenas "pacotes padrão" delas;
 * a configuração por organização (tabelas roles/permissions) entra numa etapa posterior
 * sem mudar a forma como o código verifica acesso (sempre por permissão).
 */

export const ROLES = ['ADMIN', 'MANAGER', 'ENGINEER', 'FIELD_TECH', 'CLIENT'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  MANAGER: 'Gestor de projetos',
  ENGINEER: 'Engenheiro / Responsável técnico',
  FIELD_TECH: 'Técnico de campo',
  CLIENT: 'Cliente',
};

export const PERMISSIONS = [
  'organization.manage',
  'users.read',
  'users.manage',
  'clients.read',
  'clients.write',
  /** Consultar empreendimentos (sem `read_all`, apenas os atribuídos ou sob sua responsabilidade). */
  'enterprises.read',
  /** Consultar todos os empreendimentos da organização. */
  'enterprises.read_all',
  'enterprises.write',
  /** Atribuir membros da equipe a empreendimentos. */
  'enterprises.assign',
  /** Desenhar, importar e editar áreas (novas versões) dos empreendimentos visíveis. */
  'areas.write',
  /** Validar versão de área (revisão técnica) — a versão validada alimenta a planta. */
  'areas.validate',
  /** Configurar os tipos de área e de elemento pontual da organização. */
  'area_types.manage',
  /** Emitir revisões de planta (PDF) com responsável técnico. */
  'plants.issue',
  /** Fazer levantamentos no app de campo (inclusive com pré-cadastro, antes de existir o empreendimento). */
  'surveys.collect',
  /** Triar, vincular e aprovar levantamentos recebidos do app. */
  'surveys.review',
  /** Consultar documentos (os de empreendimento seguem a visibilidade do empreendimento; os do cliente exigem `clients.read`). */
  'documents.read',
  /** Cadastrar documentos e pendências, enviar novas versões e arquivar. */
  'documents.write',
  /** Revisar (aprovar/reprovar) a versão atual de um documento. */
  'documents.review',
  /** Configurar as categorias de documento da organização. */
  'documents.categories',
  /** Consultar processos de licenciamento e licenças (segue a visibilidade do empreendimento). */
  'processes.read',
  /** Abrir e conduzir processos (etapas, trâmites) e registrar licenças. */
  'processes.write',
  /** Configurar órgãos ambientais e tipos de licença (com o roteiro de etapas). */
  'licensing.configure',
  /** Criar tarefas, ver as em aberto da organização (inclusive as de processos) e conduzir as suas. */
  'tasks.write',
  /** Conduzir (editar, concluir, excluir) as tarefas de toda a equipe. */
  'tasks.manage',
  /** Ver todas as tarefas, inclusive as concluídas/canceladas de outras pessoas (só administrador). */
  'tasks.read_all',
  /** Consultar o financeiro: contas a pagar e a receber, taxas de clientes e fluxo de caixa. */
  'finance.read',
  /** Lançar contas, parcelar, dar baixa e configurar categorias financeiras. */
  'finance.write',
  /** Consultar inventários florestais e resultados (segue a visibilidade do empreendimento). */
  'forest.read',
  /** Criar e configurar inventários florestais (amostragem, equações), corrigir dados e emitir relatórios. */
  'forest.write',
  /** Medir parcelas e árvores em campo (app ou web). */
  'forest.collect',
  'audit.read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const DEFAULT_ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: PERMISSIONS,
  MANAGER: [
    'users.read', 'clients.read', 'clients.write',
    'enterprises.read', 'enterprises.read_all', 'enterprises.write', 'enterprises.assign',
    'areas.write', 'area_types.manage', 'plants.issue', 'surveys.collect', 'surveys.review',
    'documents.read', 'documents.write', 'documents.categories',
    'processes.read', 'processes.write', 'licensing.configure', 'tasks.write', 'tasks.manage',
    'forest.read', 'forest.write', 'forest.collect', 'audit.read',
  ],
  ENGINEER: ['users.read', 'clients.read', 'enterprises.read', 'enterprises.read_all', 'enterprises.write', 'areas.write', 'areas.validate', 'plants.issue',
    'surveys.collect', 'surveys.review', 'documents.read', 'documents.write', 'documents.review', 'processes.read', 'processes.write', 'tasks.write',
    'forest.read', 'forest.write', 'forest.collect'],
  FIELD_TECH: ['enterprises.read', 'areas.write', 'surveys.collect', 'documents.read', 'documents.write', 'processes.read', 'tasks.write',
    'forest.read', 'forest.collect'],
  CLIENT: [],
};

export function permissionsFor(role: Role): readonly Permission[] {
  return DEFAULT_ROLE_PERMISSIONS[role] ?? [];
}
