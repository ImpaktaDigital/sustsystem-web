import { api } from '../api/client';
import type { DocumentDetail } from '../api/types';
import { DOCUMENT_MAX_BYTES, documentContentType, fileExtension, formatBytes } from '../lib/shared';

/** Confere tipo e tamanho antes de enviar (a API valida de novo). Retorna a mensagem de erro, ou null. */
export function checkDocumentFile(file: File): string | null {
  if (!documentContentType(file.name)) return `Tipo de arquivo não aceito (.${fileExtension(file.name) || '?'})`;
  if (file.size > DOCUMENT_MAX_BYTES) return `Arquivo maior que ${formatBytes(DOCUMENT_MAX_BYTES)}`;
  if (file.size === 0) return 'Arquivo vazio';
  return null;
}

async function sha256(file: File) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Envia uma nova versão: a API devolve um link temporário, o navegador envia o arquivo direto ao storage
 * (sem passar pela API) e depois confirma. Retorna o documento atualizado.
 */
export async function uploadDocumentVersion(documentId: string, file: File, notes?: string) {
  const error = checkDocumentFile(file);
  if (error) throw new Error(error);
  const upload = await api.post<{ versionId: string; method: 'PUT'; url: string; headers: Record<string, string> }>(
    `/documents/${documentId}/versions`,
    { fileName: file.name, sizeBytes: file.size, checksum: await sha256(file), notes: notes?.trim() || undefined },
  );
  const res = await fetch(upload.url, { method: upload.method, headers: upload.headers, body: file });
  if (!res.ok) throw new Error(`Não foi possível enviar o arquivo (HTTP ${res.status})`);
  return api.post<DocumentDetail>(`/documents/${documentId}/versions/${upload.versionId}/uploaded`);
}

/** Abre (nova aba) ou baixa uma versão por link temporário. */
export async function openDocumentVersion(documentId: string, versionId: string, download: boolean) {
  // A aba é aberta antes da chamada para não ser bloqueada pelo navegador.
  const tab = download ? null : window.open('', '_blank');
  try {
    const { url } = await api.get<{ url: string }>(`/documents/${documentId}/versions/${versionId}/url`, { download });
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else {
      const link = Object.assign(document.createElement('a'), { href: url, rel: 'noopener' });
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  } catch (error) {
    tab?.close();
    throw error;
  }
}
