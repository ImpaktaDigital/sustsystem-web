import { api } from '../api/client';

/**
 * Arquiva o PDF emitido no object storage: a API devolve um link temporário, o navegador envia o arquivo direto
 * (sem passar pela API) e depois confirma. O arquivo de uma revisão é imutável.
 */
export async function archivePlantPdf(plantId: string, bytes: Uint8Array) {
  const upload = await api.post<{ method: 'PUT'; url: string; headers: Record<string, string> }>(`/plants/${plantId}/file`);
  const res = await fetch(upload.url, { method: upload.method, headers: upload.headers, body: new Blob([bytes as BlobPart], { type: 'application/pdf' }) });
  if (!res.ok) throw new Error(`Não foi possível arquivar o PDF (HTTP ${res.status})`);
  await api.post(`/plants/${plantId}/file/uploaded`);
}

/** Baixa um arquivo por link (o storage já responde como anexo, com o nome do arquivo). */
export function downloadFromUrl(url: string) {
  const link = Object.assign(document.createElement('a'), { href: url, rel: 'noopener' });
  document.body.appendChild(link);
  link.click();
  link.remove();
}
