/** Tarefas, agenda e notificações (Parte 8): rótulos e regras de prazo compartilhados entre API, Web e App. */

export const TASK_STATUSES = ['OPEN', 'IN_PROGRESS', 'DONE', 'CANCELLED'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  OPEN: 'A fazer',
  IN_PROGRESS: 'Em andamento',
  DONE: 'Concluída',
  CANCELLED: 'Cancelada',
};

export const OPEN_TASK_STATUSES: readonly TaskStatus[] = ['OPEN', 'IN_PROGRESS'];

export const TASK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  LOW: 'Baixa',
  NORMAL: 'Normal',
  HIGH: 'Alta',
  URGENT: 'Urgente',
};

export const NOTIFICATION_CATEGORIES = ['DEADLINE', 'TASK', 'ASSIGNMENT', 'REVIEW', 'PROGRESS', 'FINANCE', 'SYSTEM'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  DEADLINE: 'Prazos e vencimentos',
  TASK: 'Tarefas',
  ASSIGNMENT: 'Responsabilidades atribuídas',
  REVIEW: 'Revisões',
  PROGRESS: 'Andamento de processos e levantamentos',
  FINANCE: 'Financeiro',
  SYSTEM: 'Sistema',
};

export const NOTIFICATION_SEVERITIES = ['INFO', 'WARNING', 'CRITICAL'] as const;
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

/** Origens de prazo que aparecem na agenda e geram avisos. As financeiras só para quem tem `finance.read`. */
export const DEADLINE_SOURCES = [
  'license_renewal', 'license_expiry', 'document_expiry', 'document_due', 'process_deadline', 'stage_due', 'agency_request', 'task_due',
  'receivable_due', 'payable_due', 'client_fee_due',
] as const;
export type DeadlineSource = (typeof DEADLINE_SOURCES)[number];

export const DEADLINE_SOURCE_LABELS: Record<DeadlineSource, string> = {
  license_renewal: 'Renovação de licença',
  license_expiry: 'Vencimento de licença',
  document_expiry: 'Validade de documento',
  document_due: 'Prazo de pendência',
  process_deadline: 'Prazo de processo',
  stage_due: 'Prazo de etapa',
  agency_request: 'Resposta a exigência',
  task_due: 'Prazo de tarefa',
  receivable_due: 'Parcela a receber',
  payable_due: 'Conta a pagar',
  client_fee_due: 'Taxa / guia do cliente',
};

/** Antecedência (dias) do primeiro aviso de cada origem. */
export const DEADLINE_LEAD_DAYS: Record<DeadlineSource, number> = {
  license_renewal: 30,
  license_expiry: 30,
  document_expiry: 30,
  document_due: 7,
  process_deadline: 15,
  stage_due: 7,
  agency_request: 7,
  task_due: 2,
  receivable_due: 3,
  payable_due: 5,
  client_fee_due: 7,
};

/** Estágio do prazo em relação a hoje: cada estágio gera um aviso (próximo, hoje, vencido). */
export type DeadlineStage = 'upcoming' | 'today' | 'overdue';

/** Diferença em dias entre duas datas AAAA-MM-DD (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}

/** Estágio do prazo `due` em `today` (AAAA-MM-DD), ou null se ainda fora da antecedência. */
export function deadlineStage(due: string, today: string, leadDays: number): DeadlineStage | null {
  const left = daysBetween(today, due);
  if (left < 0) return 'overdue';
  if (left === 0) return 'today';
  return left <= leadDays ? 'upcoming' : null;
}

export const DEADLINE_STAGE_SEVERITY: Record<DeadlineStage, NotificationSeverity> = {
  upcoming: 'INFO',
  today: 'WARNING',
  overdue: 'CRITICAL',
};

/** "vence hoje", "vence em 3 dias", "venceu há 2 dias". */
export function dueText(due: string, today: string): string {
  const left = daysBetween(today, due);
  if (left === 0) return 'vence hoje';
  if (left === 1) return 'vence amanhã';
  if (left > 1) return `vence em ${left} dias`;
  if (left === -1) return 'venceu ontem';
  return `venceu há ${-left} dias`;
}

/** Origens financeiras (visíveis e avisadas só a quem tem `finance.read`). */
export const FINANCE_DEADLINE_SOURCES: readonly DeadlineSource[] = ['receivable_due', 'payable_due', 'client_fee_due'];
