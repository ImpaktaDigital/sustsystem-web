/** Licenciamento ambiental (seção 5.4): situações, rótulos e regras de prazo compartilhados entre API e Web. */

export const PROCESS_STATUSES = ['PREPARING', 'FILED', 'REQUIREMENTS', 'COMPLETED', 'DENIED', 'CANCELLED'] as const;
export type ProcessStatus = (typeof PROCESS_STATUSES)[number];

export const PROCESS_STATUS_LABELS: Record<ProcessStatus, string> = {
  PREPARING: 'Em preparação',
  FILED: 'Protocolado / em análise',
  REQUIREMENTS: 'Exigências do órgão',
  COMPLETED: 'Concluído (deferido)',
  DENIED: 'Indeferido',
  CANCELLED: 'Arquivado / cancelado',
};

/** Situações em que o processo ainda está em andamento. */
export const OPEN_PROCESS_STATUSES: readonly ProcessStatus[] = ['PREPARING', 'FILED', 'REQUIREMENTS'];
export const isOpenProcess = (status: ProcessStatus) => OPEN_PROCESS_STATUSES.includes(status);

export const STAGE_STATUSES = ['PENDING', 'IN_PROGRESS', 'DONE', 'SKIPPED'] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  PENDING: 'A fazer',
  IN_PROGRESS: 'Em andamento',
  DONE: 'Concluída',
  SKIPPED: 'Não se aplica',
};

export const PROCESS_EVENT_KINDS = ['PROTOCOL', 'AGENCY_REQUEST', 'RESPONSE', 'INSPECTION', 'PUBLICATION', 'MEETING', 'OTHER'] as const;
export type ProcessEventKind = (typeof PROCESS_EVENT_KINDS)[number];

export const PROCESS_EVENT_LABELS: Record<ProcessEventKind, string> = {
  PROTOCOL: 'Protocolo',
  AGENCY_REQUEST: 'Exigência do órgão',
  RESPONSE: 'Resposta / complementação',
  INSPECTION: 'Vistoria',
  PUBLICATION: 'Publicação',
  MEETING: 'Reunião / audiência',
  OTHER: 'Outro',
};

export const AGENCY_SPHERES = ['FEDERAL', 'STATE', 'MUNICIPAL'] as const;
export type AgencySphere = (typeof AGENCY_SPHERES)[number];

export const AGENCY_SPHERE_LABELS: Record<AgencySphere, string> = {
  FEDERAL: 'Federal',
  STATE: 'Estadual',
  MUNICIPAL: 'Municipal',
};

export const LICENSE_STATUSES = ['ACTIVE', 'SUPERSEDED', 'REVOKED'] as const;
export type LicenseStatus = (typeof LICENSE_STATUSES)[number];

export const LICENSE_STATUS_LABELS: Record<LicenseStatus, string> = {
  ACTIVE: 'Vigente',
  SUPERSEDED: 'Substituída',
  REVOKED: 'Cancelada / cassada',
};

/** Antecedência padrão para requerer a renovação (Res. CONAMA 237/1997, art. 18, § 4º: 120 dias). */
export const DEFAULT_RENEWAL_NOTICE_DAYS = 120;

/** Data limite para requerer a renovação (AAAA-MM-DD), ou null sem validade. */
export function renewalDueDate(expiresAt: string | null | undefined, noticeDays: number | null | undefined): string | null {
  if (!expiresAt) return null;
  const date = new Date(`${expiresAt.slice(0, 10)}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (noticeDays ?? DEFAULT_RENEWAL_NOTICE_DAYS));
  return date.toISOString().slice(0, 10);
}

/** Validade sugerida a partir da emissão e da validade típica do tipo (AAAA-MM-DD). */
export function addMonths(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}
