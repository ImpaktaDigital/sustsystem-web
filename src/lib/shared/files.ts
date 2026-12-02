/**
 * Arquivos da gestão documental (seção 4.6): tipos aceitos, limite de tamanho e situação dos documentos.
 * O tipo do arquivo é decidido pela extensão (não pelo que o navegador informa), e executáveis nunca são aceitos.
 */

export const DOCUMENT_MAX_BYTES = 25 * 1024 * 1024;

/** Extensão → Content-Type gravado no storage. */
export const DOCUMENT_FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  txt: 'text/plain',
  csv: 'text/csv',
  dwg: 'application/acad',
  dxf: 'application/dxf',
  kml: 'application/vnd.google-earth.kml+xml',
  kmz: 'application/vnd.google-earth.kmz',
  geojson: 'application/geo+json',
  zip: 'application/zip',
};

export const DOCUMENT_ACCEPT = Object.keys(DOCUMENT_FILE_TYPES).map((e) => `.${e}`).join(',');

export function fileExtension(fileName: string): string {
  const match = /\.([a-z0-9]{1,8})$/i.exec(fileName.trim());
  return match ? match[1].toLowerCase() : '';
}

/** Content-Type do arquivo, ou null se a extensão não é aceita. */
export function documentContentType(fileName: string): string | null {
  return DOCUMENT_FILE_TYPES[fileExtension(fileName)] ?? null;
}

/**
 * Situação do documento:
 * - PENDING: ainda sem arquivo (pendência, ex.: aguardando o cliente enviar);
 * - RECEIVED: arquivo enviado, aguardando revisão técnica;
 * - APPROVED / REJECTED: resultado da revisão da versão atual (reprovado volta a ser pendência).
 */
export const DOCUMENT_STATUSES = ['PENDING', 'RECEIVED', 'APPROVED', 'REJECTED'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const DOCUMENT_STATUS_LABELS: Record<DocumentStatus, string> = {
  PENDING: 'Pendente',
  RECEIVED: 'Aguardando revisão',
  APPROVED: 'Aprovado',
  REJECTED: 'Reprovado',
};

/** Dias de antecedência para considerar um documento "vencendo". */
export const DOCUMENT_EXPIRING_DAYS = 30;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}
