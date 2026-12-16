/** Tipos das respostas da API (espelham o contrato OpenAPI em /docs/openapi.json). */
import type {
  AgencySphere, DeadlineSource, DocumentStatus, LicenseStatus, NotificationCategory, NotificationSeverity, Permission, ProcessEventKind,
  ProcessStatus, Role, StageStatus, TaskPriority, TaskStatus, FinanceFlow as Flow, InstallmentStatus as InstStatus, PaymentMethod as Method,
} from '../lib/shared';

export type RecordStatus = 'ACTIVE' | 'INACTIVE';
export type PersonType = 'PF' | 'PJ';
export type EnterpriseType = 'INDUSTRIAL_PLANT' | 'BUSINESS_UNIT' | 'FACILITY' | 'RURAL_PROPERTY' | 'URBAN_PROPERTY' | 'OTHER';

export const ENTERPRISE_TYPE_LABELS: Record<EnterpriseType, string> = {
  INDUSTRIAL_PLANT: 'Fábrica / planta industrial',
  BUSINESS_UNIT: 'Unidade / filial',
  FACILITY: 'Instalação',
  RURAL_PROPERTY: 'Propriedade rural',
  URBAN_PROPERTY: 'Imóvel urbano',
  OTHER: 'Outro',
};

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** Identidade visual da organização (null = padrão do SustSystem). */
export interface Branding {
  primaryColor: string | null;
  secondaryColor: string | null;
  /** Caminho da logo, relativo à base da API. */
  logoPath: string | null;
  logoOnPrimary: boolean;
}

export interface Me {
  user: {
    id: string; name: string; email: string; isPlatformAdmin: boolean; lastLoginAt: string | null;
    /** Registro no CREA (número e UF); `crea` já formatado, ex.: "CREA-SP 5061234567". */
    creaNumber: string | null; creaState: string | null; crea: string | null;
  };
  organization: { id: string; name: string; document: string | null; branding: Branding };
  role: Role;
  roleLabel: string;
  permissions: Permission[];
  organizations: Array<{ id: string; name: string; role: Role }>;
}

export interface Address {
  zipCode?: string | null;
  street?: string | null;
  number?: string | null;
  complement?: string | null;
  district?: string | null;
  city?: string | null;
  state?: string | null;
}

export interface Contact {
  id: string;
  name: string;
  position: string | null;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
  isLegalRepresentative: boolean;
  notes: string | null;
}

export interface EnterpriseSummary {
  id: string;
  name: string;
  type: EnterpriseType;
  city: string | null;
  state: string | null;
  status: RecordStatus;
}

export interface Client extends Address {
  id: string;
  type: PersonType;
  name: string;
  tradeName: string | null;
  document: string;
  stateRegistration: string | null;
  municipalRegistration: string | null;
  mainCnae: string | null;
  secondaryCnaes: string[];
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
  _count?: { enterprises: number };
  contacts?: Contact[];
  enterprises?: EnterpriseSummary[];
}

export interface UserSummary {
  id: string;
  name: string;
  email: string;
  creaNumber?: string | null;
  creaState?: string | null;
}

export interface UtmZone {
  zone: number;
  hemisphere: 'N' | 'S';
  epsg: number;
  label: string;
}

export interface Activity {
  id?: string;
  cnae: string | null;
  description: string;
  isMain: boolean;
}

export interface Enterprise extends Address {
  id: string;
  clientId: string;
  name: string;
  code: string | null;
  type: EnterpriseType;
  latitude: number | null;
  longitude: number | null;
  totalAreaM2: number | null;
  builtAreaM2: number | null;
  carNumber: string | null;
  propertyRegistration: string | null;
  registryOffice: string | null;
  ccirNumber: string | null;
  nirfNumber: string | null;
  sigefCode: string | null;
  municipalPropertyRegistration: string | null;
  responsibleUserId: string | null;
  notes: string | null;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
  utmZone: UtmZone | null;
  client: { id: string; name: string; tradeName: string | null; document: string; type: PersonType };
  responsible: UserSummary | null;
  activities?: Activity[];
  assignments?: Array<{ user: UserSummary }>;
  /** Totais das abas (só no detalhe). */
  counts?: { plants: number; photos: number; documents: number; processes: number };
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  roleLabel: string;
  creaNumber: string | null;
  creaState: string | null;
  /** "CREA-SP 5061234567" ou null. */
  crea: string | null;
  status: RecordStatus;
  lastLoginAt: string | null;
  memberSince: string;
  /** Registros feitos pelo usuário na organização; com registros, só é possível inativar. */
  activityCount: number;
  canDelete: boolean;
}

export interface AuditLog {
  id: string;
  entityType: string;
  entityId: string | null;
  action: string;
  details: Record<string, unknown> | null;
  createdAt: string;
  user: UserSummary | null;
}

export interface Organization {
  id: string;
  name: string;
  document: string | null;
  status: RecordStatus;
  createdAt: string;
  _count?: { members?: number; clients: number; enterprises: number };
  members?: Array<{ role: Role; roleLabel: string; status: RecordStatus; createdAt: string; user: UserSummary & { lastLoginAt: string | null } }>;
}

export interface EnterpriseFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    id: string;
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: { id: string; name: string; status: RecordStatus; clientName: string };
  }>;
}

export interface ClimateSource { name: string; description: string; url: string; license: string }

/** GET /enterprises/temperatures — temperatura atual (MET Norway) em cada empreendimento do mapa. */
export interface EnterpriseTemperatures {
  generatedAt: string;
  truncated: boolean;
  source: ClimateSource;
  items: Array<{ id: string; longitude: number; latitude: number; current: { temperature: number; time: string } | null }>;
}

/** GET /climate/temperature-grid — temperatura atual numa grade sobre a área visível (linhas do norte para o sul). */
export interface TemperatureGrid {
  step: number;
  west: number;
  south: number;
  east: number;
  north: number;
  cols: number;
  rows: number;
  values: Array<number | null>;
  generatedAt: string;
  source: ClimateSource;
}

// ───────────── Áreas (Parte 3) ─────────────

export type AreaSourceMethod = 'MANUAL_WEB' | 'VERTEX_LIST' | 'IMPORT_FILE' | 'GPS_VERTICES' | 'GPS_WALK' | 'MEASURED' | 'AR_SCAN';

export const SOURCE_METHOD_LABELS: Record<AreaSourceMethod, string> = {
  MANUAL_WEB: 'Desenho no mapa',
  VERTEX_LIST: 'Coordenadas digitadas',
  IMPORT_FILE: 'Importação de arquivo',
  GPS_VERTICES: 'Vértices por GPS',
  GPS_WALK: 'Percurso GPS',
  MEASURED: 'Medidas no local (trena/laser)',
  AR_SCAN: 'Escaneamento pela câmera (RA)',
};

export interface PolygonGeometry {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface AreaType {
  id: string;
  name: string;
  color: string;
  description: string | null;
  sortOrder: number;
  status: RecordStatus;
  areaCount?: number;
}

export interface AreaVersion {
  id: string;
  version: number;
  geometry: PolygonGeometry;
  areaM2: number;
  perimeterM: number;
  vertexCount: number;
  sourceMethod: AreaSourceMethod;
  coordinateSystem: string | null;
  notes: string | null;
  createdAt: string;
  createdBy: { id: string | null; name: string | null } | null;
  validatedAt: string | null;
  validatedBy: { id: string | null; name: string | null } | null;
}

export interface Area {
  id: string;
  enterpriseId: string;
  name: string;
  notes: string | null;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
  areaType: { id: string; name: string; color: string };
  currentVersion: AreaVersion;
  validatedVersion: number | null;
}

// ───────────── Elementos pontuais e plantas (Parte 4) ─────────────

export type SymbolShape = 'CIRCLE' | 'SQUARE' | 'TRIANGLE' | 'DIAMOND' | 'HEXAGON';

export interface ElementType {
  id: string;
  name: string;
  shape: SymbolShape;
  code: string;
  color: string;
  description: string | null;
  sortOrder: number;
  status: RecordStatus;
  elementCount?: number;
}

export interface MapElement {
  id: string;
  enterpriseId: string;
  elementTypeId: string;
  name: string;
  specification: string | null;
  notes: string | null;
  latitude: number;
  longitude: number;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
  elementType: { id: string; name: string; shape: SymbolShape; code: string; color: string };
}

// ───────────── Linhas (Fase 8A) ─────────────

export type LineStyle = 'SOLID' | 'DASHED' | 'DOTTED' | 'DASH_DOT';

export interface LineType {
  id: string;
  name: string;
  color: string;
  style: LineStyle;
  width: number;
  description: string | null;
  sortOrder: number;
  status: RecordStatus;
  lineCount?: number;
}

export interface MapLine {
  id: string;
  enterpriseId: string;
  lineTypeId: string;
  name: string;
  notes: string | null;
  /** [[longitude, latitude], ...] (mínimo 2). */
  coordinates: Array<[number, number]>;
  lengthM: number;
  sourceMethod: AreaSourceMethod;
  coordinateSystem: string | null;
  status: RecordStatus;
  createdAt: string;
  updatedAt: string;
  lineType: { id: string; name: string; color: string; style: LineStyle; width: number; sortOrder: number };
}

/** LOCATION: planta de localização (substituída pela de percurso; revisões antigas continuam disponíveis). */
export type PlantKind = 'LOCATION' | 'DELIMITATION' | 'RELIEF' | 'ROUTE';

/** Planta de relevo: equidistância das curvas (null = automática) e cores por altitude. */
export interface ReliefOptions { interval: number | null; hypsometric: boolean }

export const PLANT_KIND_LABELS: Record<PlantKind, string> = {
  LOCATION: 'Planta de localização',
  DELIMITATION: 'Planta de delimitação',
  RELIEF: 'Planta de relevo',
  ROUTE: 'Planta de percurso',
};

/** Etapa do roteiro guiado (instrução em português, como o serviço de rotas devolve). */
export interface RouteStep {
  instruction: string;
  /** Vias da etapa (nome ou número da rodovia). */
  streets: string[];
  /** Distância (m) e tempo (s) da etapa, até a próxima manobra. */
  distanceM: number;
  durationS: number;
  /** Local da manobra. */
  point: [number, number];
  /** Tipo de manobra do Valhalla (partida, curva, rotatória, chegada...). */
  type: number;
}

/** Percurso da planta de percurso, guardado no layout da revisão (o PDF sai igual mesmo que o mapa viário mude). */
export interface RouteData {
  origin: { label: string; point: [number, number] };
  destination: { label: string; point: [number, number] };
  distanceM: number;
  durationS: number;
  /** Traçado simplificado [lng, lat]. */
  geometry: Array<[number, number]>;
  steps: RouteStep[];
  hasToll: boolean;
  hasFerry: boolean;
  hasHighway: boolean;
  provider: string;
  /** Data e hora do cálculo (ISO). */
  computedAt: string;
}

export interface PlantSummary {
  id: string;
  kind: PlantKind;
  revision: number;
  title: string;
  revisionNotes: string | null;
  issueDate: string;
  responsibleName: string;
  /** CREA do responsável técnico na data da emissão. */
  responsibleCrea: string | null;
  sheetSize: string;
  scaleDenominator: number;
  crsEpsg: number;
  createdAt: string;
  issuedBy: { id: string; name: string } | null;
  /** PDF emitido arquivado no storage (revisões antigas podem não ter). */
  fileSize: number | null;
  fileUploadedAt: string | null;
  /** Link temporário de download do PDF arquivado. */
  fileUrl: string | null;
}

export interface PlantSnapshotArea {
  areaId: string;
  versionId: string;
  version: number;
  validated: boolean;
  name: string;
  typeName: string;
  color: string;
  sortOrder: number;
  areaM2: number;
  perimeterM: number;
  vertexCount: number;
  vertexTable: boolean;
  geometry: PolygonGeometry;
}

export interface PlantSnapshotElement {
  id: string;
  name: string;
  specification: string | null;
  latitude: number;
  longitude: number;
  typeId: string;
  typeName: string;
  shape: SymbolShape;
  code: string;
  color: string;
  sortOrder: number;
}

/** Cotas (medida de cada lado) na planta: todas as áreas, só as com quadro de vértices, ou nenhuma. */
export type SideLabels = 'all' | 'table' | 'none';

export interface PlantSnapshotLine {
  id: string;
  name: string;
  coordinates: Array<[number, number]>;
  lengthM: number;
  typeId: string;
  typeName: string;
  color: string;
  style: LineStyle;
  width: number;
  sortOrder: number;
}

export interface PlantRecord extends PlantSummary {
  /** `sideLabels` ausente nas revisões emitidas antes das cotas: reimpressas sem cotas, iguais à emissão. */
  layout: { basemap: 'satellite' | 'streets'; center: [number, number]; zone: number; hemisphere: 'N' | 'S'; sideLabels?: SideLabels; relief?: ReliefOptions; route?: RouteData };
  snapshot: {
    organization: { name: string };
    enterprise: {
      id: string; name: string; code: string | null; street: string | null; number: string | null; district: string | null;
      city: string | null; state: string | null; zipCode: string | null; carNumber: string | null; propertyRegistration: string | null;
      latitude: number | null; longitude: number | null;
    };
    client: { name: string; tradeName: string | null; document: string };
    versionSource: 'validated' | 'current';
    areas: PlantSnapshotArea[];
    elements: PlantSnapshotElement[];
    /** Ausente nas revisões emitidas antes das linhas. */
    lines?: PlantSnapshotLine[];
  };
}

// ───────────── Levantamentos de campo (Parte 5) ─────────────

export type SurveyStatus = 'RECEIVED' | 'APPROVED' | 'REJECTED';

export const SURVEY_STATUS_LABELS: Record<SurveyStatus, string> = {
  RECEIVED: 'Em triagem',
  APPROVED: 'Aprovado',
  REJECTED: 'Rejeitado',
};

export interface PreRegistration {
  clientType?: PersonType;
  clientName?: string;
  clientDocument?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  enterpriseName?: string;
  enterpriseType?: string;
  street?: string;
  number?: string;
  district?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  projectHint?: string;
  clientId?: string;
}

export interface SurveySummary {
  id: string;
  title: string;
  status: SurveyStatus;
  preRegistration: PreRegistration | null;
  startedAt: string;
  receivedAt: string;
  reviewedAt: string | null;
  centroidLat: number | null;
  centroidLng: number | null;
  enterprise: { id: string; name: string } | null;
  collectedBy: { id: string; name: string } | null;
  _count: { features: number; photos: number };
}

export interface SurveyFeature {
  id: string;
  kind: 'AREA' | 'ELEMENT' | 'LINE';
  name: string;
  suggestedTypeId: string | null;
  method: AreaSourceMethod;
  geometry: { type: 'Polygon'; coordinates: number[][][] } | { type: 'Point'; coordinates: number[] } | { type: 'LineString'; coordinates: number[][] };
  vertexAccuracies: Array<number | null> | null;
  specification: string | null;
  notes: string | null;
  status: 'PENDING' | 'APPROVED' | 'DISCARDED';
  resultAreaId: string | null;
  resultElementId: string | null;
  resultLineId?: string | null;
  areaM2: number | null;
  perimeterM: number | null;
  lengthM?: number | null;
}

export interface SurveyPhoto {
  id: string;
  featureId: string | null;
  contentType: string;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
  heading: number | null;
  takenAt: string;
  caption: string | null;
  uploadedAt: string | null;
  url: string | null;
}

/** Foto de levantamento aprovado, exibida no empreendimento. */
export interface EnterprisePhoto extends SurveyPhoto {
  url: string;
  survey: { id: string; title: string; startedAt: string; collectedBy: { id: string; name: string } | null };
  feature: { id: string; name: string; kind: 'AREA' | 'ELEMENT' | 'LINE' } | null;
}

export interface SurveyDetail extends Omit<SurveySummary, '_count' | 'enterprise'> {
  notes: string | null;
  finishedAt: string | null;
  deviceInfo: Record<string, unknown> | null;
  reviewNotes: string | null;
  enterprise: { id: string; name: string; clientId: string; status: RecordStatus } | null;
  reviewedBy: { id: string; name: string } | null;
  features: SurveyFeature[];
  photos: SurveyPhoto[];
}

// ───────────── Parte 6 — Documentos ─────────────

export type { DocumentStatus } from '../lib/shared';

export interface DocumentCategory {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  status: RecordStatus;
  documentCount?: number;
}

export interface PersonRef {
  id: string;
  name: string;
}

export interface DocumentFile {
  id: string;
  version: number;
  fileName: string;
  contentType: string;
  sizeBytes: number | null;
  uploadedAt: string;
}

export interface DocumentItem {
  id: string;
  clientId: string;
  enterpriseId: string | null;
  categoryId: string;
  title: string;
  description: string | null;
  number: string | null;
  issuer: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  dueDate: string | null;
  responsibleUserId: string | null;
  status: DocumentStatus;
  currentVersion: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: { id: string; name: string };
  client: { id: string; name: string; tradeName: string | null };
  enterprise: { id: string; name: string } | null;
  responsible: PersonRef | null;
  currentFile: DocumentFile | null;
  process: { id: string; title: string } | null;
  license: { id: string; number: string } | null;
  processId: string | null;
  licenseId: string | null;
}

export interface DocumentVersion extends DocumentFile {
  checksum: string | null;
  notes: string | null;
  reviewDecision: 'APPROVED' | 'REJECTED' | null;
  reviewNotes: string | null;
  reviewedAt: string | null;
  uploadedBy: PersonRef | null;
  reviewedBy: PersonRef | null;
}

export interface DocumentDetail extends DocumentItem {
  createdBy: PersonRef | null;
  versions: DocumentVersion[];
}

export interface DocumentSummary {
  total: number;
  pending: number;
  review: number;
  overdue: number;
  expired: number;
  expiring: number;
}

export type DocumentSituation = 'pending' | 'review' | 'overdue' | 'expired' | 'expiring';

// ───────────── Parte 7 — Licenciamento ─────────────

export interface Agency {
  id: string;
  name: string;
  acronym: string;
  sphere: AgencySphere;
  state: string | null;
  city: string | null;
  website: string | null;
  notes: string | null;
  status: RecordStatus;
  processCount?: number;
  licenseCount?: number;
}

export interface LicenseType {
  id: string;
  name: string;
  acronym: string;
  description: string | null;
  defaultValidityMonths: number | null;
  renewalNoticeDays: number | null;
  stageTemplate: string[];
  sortOrder: number;
  status: RecordStatus;
  processCount?: number;
  licenseCount?: number;
}

type Ref<K extends string> = { id: string } & Record<K, string>;

export interface ProcessStage {
  id: string;
  name: string;
  sequence: number;
  status: StageStatus;
  dueDate: string | null;
  completedAt: string | null;
  responsibleUserId: string | null;
  responsible?: PersonRef | null;
  notes: string | null;
}

export interface ProcessEvent {
  id: string;
  kind: ProcessEventKind;
  date: string;
  protocolNumber: string | null;
  description: string;
  responseDueDate: string | null;
  createdAt: string;
  createdBy: PersonRef | null;
}

export interface ProcessItem {
  id: string;
  enterpriseId: string;
  clientId: string;
  agencyId: string | null;
  licenseTypeId: string | null;
  title: string;
  processNumber: string | null;
  status: ProcessStatus;
  openedAt: string | null;
  filedAt: string | null;
  deadline: string | null;
  closedAt: string | null;
  responsibleUserId: string | null;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  enterprise: Ref<'name'>;
  client: { id: string; name: string; tradeName: string | null };
  agency: { id: string; acronym: string; name: string } | null;
  licenseType: { id: string; acronym: string; name: string } | null;
  responsible: PersonRef | null;
  nextStage: Pick<ProcessStage, 'id' | 'name' | 'dueDate' | 'status'> | null;
  progress: { done: number; total: number };
}

export interface LicenseItem {
  id: string;
  enterpriseId: string;
  clientId: string;
  processId: string | null;
  licenseTypeId: string | null;
  agencyId: string | null;
  number: string;
  issuedAt: string | null;
  expiresAt: string | null;
  renewalNoticeDays: number | null;
  renewalDueDate: string | null;
  status: LicenseStatus;
  notes: string | null;
  createdAt: string;
  enterprise: Ref<'name'>;
  client: { id: string; name: string; tradeName: string | null };
  agency: { id: string; acronym: string; name: string } | null;
  licenseType: { id: string; acronym: string; name: string } | null;
  process: { id: string; title: string; status: ProcessStatus } | null;
  supersededBy: { id: string; number: string } | null;
  supersedes: { id: string; number: string } | null;
}

export interface LicenseDetail extends LicenseItem {
  createdBy: PersonRef | null;
  counts: { documents: number };
}

export interface ProcessDetail extends ProcessItem {
  createdBy: PersonRef | null;
  stages: ProcessStage[];
  events: ProcessEvent[];
  licenses: Array<Omit<LicenseItem, 'enterprise' | 'client' | 'agency' | 'process' | 'supersededBy' | 'supersedes'>>;
  counts: { documents: number; pendingDocuments: number };
}

export interface LicensingSummary {
  open: number;
  requirements: number;
  overdue: number;
  licensesValid: number;
  licensesRenewal: number;
  licensesExpired: number;
}

export type ProcessSituation = 'open' | 'requirements' | 'overdue' | 'closed';
export type LicenseSituation = 'valid' | 'renewal' | 'expired' | 'inactive';

// ───────────── Parte 8 — Tarefas, agenda e notificações ─────────────

export type { DeadlineSource, NotificationCategory, NotificationSeverity, TaskPriority, TaskStatus } from '../lib/shared';

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  body: string | null;
  link: string | null;
  sourceType: string;
  sourceId: string | null;
  dueDate: string | null;
  readAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  actor: PersonRef | null;
}

export interface NotificationPage extends Paginated<AppNotification> {
  unread: number;
}

export interface NotificationPreferences {
  emailDigest: boolean;
  mutedCategories: NotificationCategory[];
  lastDigestAt: string | null;
  pushEnabled: boolean;
  quietHours: boolean;
  quietStart: number;
  quietEnd: number;
}

export interface PushDevice {
  id: string;
  platform: 'ANDROID' | 'WEB';
  label: string | null;
  createdAt: string;
  lastSeenAt: string;
  lastSuccessAt: string | null;
}

export interface AgendaItem {
  source: DeadlineSource;
  sourceType: string;
  sourceId: string;
  date: string;
  title: string;
  context: string | null;
  link: string;
  enterpriseId: string | null;
  clientId: string | null;
  daysLeft: number;
  mine: boolean;
}

export interface Agenda {
  from: string;
  to: string;
  today: string;
  items: AgendaItem[];
  counts: { overdue: number; today: number; week: number };
}

export type TaskSituation = 'open' | 'overdue' | 'today' | 'week' | 'done' | 'all';

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  assigneeId: string | null;
  clientId: string | null;
  enterpriseId: string | null;
  processId: string | null;
  documentId: string | null;
  completedAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  assignee: PersonRef | null;
  createdBy: PersonRef | null;
  completedBy: PersonRef | null;
  client: PersonRef | null;
  enterprise: PersonRef | null;
  process: { id: string; title: string; processNumber: string | null } | null;
  document: { id: string; title: string } | null;
}

export interface TaskCounts {
  open: number;
  overdue: number;
  today: number;
  week: number;
  mine: number;
}

export interface TaskPage extends Paginated<Task> {
  counts: TaskCounts;
}

// ───────────── Fase 8C — Financeiro ─────────────

export type { FinanceFlow, InstallmentStatus, PaymentMethod } from '../lib/shared';

export interface FinanceCategory {
  id: string;
  flow: Flow;
  name: string;
  sortOrder: number;
  status: RecordStatus;
  entryCount?: number;
}

export interface FinanceInstallment {
  id: string;
  entryId: string;
  number: number;
  dueDate: string;
  amount: number;
  status: InstStatus;
  paidAt: string | null;
  paidAmount: number | null;
  method: Method | null;
  notes: string | null;
  overdue: boolean;
  settledAt: string | null;
  settledBy: PersonRef | null;
}

export interface FinanceEntry {
  id: string;
  flow: Flow;
  categoryId: string;
  description: string;
  clientId: string | null;
  enterpriseId: string | null;
  processId: string | null;
  licenseId: string | null;
  agencyId: string | null;
  counterparty: string | null;
  reference: string | null;
  totalAmount: number;
  notes: string | null;
  archivedAt: string | null;
  createdAt: string;
  category: PersonRef;
  client: { id: string; name: string; tradeName: string | null } | null;
  enterprise: PersonRef | null;
  process: { id: string; title: string; processNumber: string | null } | null;
  license: { id: string; number: string } | null;
  agency: { id: string; acronym: string; name: string } | null;
  createdBy: PersonRef | null;
  installments: FinanceInstallment[];
  progress: { count: number; paidCount: number; paidAmount: number; openAmount: number; overdueAmount: number; nextDue: string | null };
}

export interface InstallmentRow extends FinanceInstallment {
  entry: {
    id: string; flow: Flow; description: string; reference: string | null; counterparty: string | null; totalAmount: number; installmentCount: number;
    category: PersonRef; client: { id: string; name: string; tradeName: string | null } | null; enterprise: PersonRef | null;
    agency: { id: string; acronym: string } | null; process: { id: string; title: string } | null;
  };
}

export interface InstallmentPage extends Paginated<InstallmentRow> {
  totals: { amount: number; paidAmount: number };
}

export interface MoneyCount { amount: number; count: number }
export interface FlowSummary { open: MoneyCount; overdue: MoneyCount; dueThisMonth: MoneyCount; settledThisMonth: MoneyCount; next7: MoneyCount }
export type FinanceSummary = Record<Flow, FlowSummary> & { month: string; balance: number };

export interface CashflowMonth {
  month: string;
  received: number; paid: number;
  receivableForecast: number; payableForecast: number;
  receivableLate: number; payableLate: number;
  net: number; cumulative: number;
}
export interface Cashflow { current: string; months: CashflowMonth[] }

// ───────────── Fase 8D — Inventário florestal ─────────────

import type {
  ForestPurpose, InventoryResults, InventoryStatus, MeasurePoint, PlotShape, SamplingMethod, ThreatCategory, TreeCondition, UseGroup, VolumeEquation,
} from '../lib/shared';

export interface SpeciesSummary {
  id: number;
  name: string;
  author: string;
  family: string | null;
  vernacular: string[];
  lifeForms: string[];
  threat: ThreatCategory | null;
  threatSource: string | null;
  stateThreats: Record<string, string> | null;
  endemic: boolean;
  states: string[];
  domains: string[];
  synonym?: string | null;
}

export interface SpeciesStatus { species: number; threatened: number; updatedAt: string | null; importing: boolean; photoIdentification: boolean }

export interface IdentifyResult {
  score: number;
  name: string;
  author: string;
  family: string | null;
  commonNames: string[];
  taxon: SpeciesSummary | null;
  occursInState: boolean | null;
}

export interface IdentifyResponse { results: IdentifyResult[]; remaining: number | null; message?: string; attribution?: string }

export interface ForestPlot {
  id: string;
  inventoryId: string;
  code: string;
  area: number;
  geometry: { type: 'Point'; coordinates: [number, number] } | { type: 'Polygon'; coordinates: number[][][] } | null;
  accuracy: number | null;
  stratum: string | null;
  measuredAt: string | null;
  notes: string | null;
  collectedBy: PersonRef | null;
  treeCount: number;
}

export interface ForestInventory {
  id: string;
  enterpriseId: string;
  processId: string | null;
  title: string;
  purpose: ForestPurpose;
  status: InventoryStatus;
  method: SamplingMethod;
  plotShape: PlotShape;
  plotDimA: number;
  plotDimB: number | null;
  plotArea: number;
  totalArea: number;
  areaId: string | null;
  measurePoint: MeasurePoint;
  measuresCircumference: boolean;
  minDiameter: number;
  confidence: number;
  targetError: number;
  volumeEquation: VolumeEquation | null;
  woodDensity: number | null;
  stackingFactor: number | null;
  classWidth: number;
  state: string | null;
  biome: string | null;
  vegetationType: string | null;
  useGroups: Record<string, UseGroup>;
  notes: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  enterprise: { id: string; name: string; city: string | null; state: string | null };
  process?: { id: string; title: string; processNumber: string | null } | null;
  responsible: (PersonRef & { crea?: string | null }) | null;
  /** Quem assina o relatório (com CREA): o responsável do inventário ou, sem CREA, o do empreendimento. */
  technicalResponsible?: (PersonRef & { crea: string | null }) | null;
  createdBy?: PersonRef | null;
  plotCount?: number;
  treeCount?: number;
}

export interface ForestInventoryDetail extends ForestInventory {
  plots: ForestPlot[];
  population: { name: string; areaHa: number; geometry: { type: 'Polygon'; coordinates: number[][][] } } | null;
}

export interface ForestTree {
  id: string;
  plotId: string;
  number: number;
  taxonId: number | null;
  morphoName: string | null;
  vernacularName: string | null;
  diameters: number[];
  height: number | null;
  condition: TreeCondition;
  identification: { source: string; score: number; name: string } | null;
  notes: string | null;
  plot: { code: string };
  taxon: {
    id: number; canonicalName: string; scientificName: string; family: string | null; vernacular: string[];
    threat: ThreatCategory | null; threatSource: string | null; stateThreats: Record<string, string> | null; endemic: boolean;
  } | null;
}

export interface InventoryResultsResponse {
  inventory: ForestInventory;
  results: Omit<InventoryResults, 'warnings'> & { warnings: Array<InventoryResults['warnings'][number] & { plotCode: string }> };
  species: Record<string, { taxonId: number | null; vernacular: string | null; author: string; threatSource: string | null; stateThreat: string | null; endemic: boolean; useGroup: UseGroup }>;
  products: Record<string, { volume: number; species: number }> | null;
  generatedAt: string;
}
