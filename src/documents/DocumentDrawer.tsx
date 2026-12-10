import {
  ActionIcon, Alert, Anchor, Badge, Button, Card, Divider, Drawer, FileButton, Group, Menu, Modal, SimpleGrid, Stack, Tabs, Text, Textarea, Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import {
  IconArchive, IconArchiveOff, IconCheck, IconDots, IconDownload, IconExternalLink, IconPencil, IconTrash, IconUpload, IconX,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { DocumentDetail } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { AuditTimeline } from '../components/AuditTimeline';
import { Field, LoadingBlock } from '../components/common';
import { notifyError, notifySuccess } from '../components/notify';
import { DOCUMENT_ACCEPT, formatBytes } from '../lib/shared';
import { formatDateTime } from '../lib/masks';
import { DocumentFormModal } from './DocumentFormModal';
import { checkDocumentFile, openDocumentVersion, uploadDocumentVersion } from './files';
import { DocumentStatusBadge, ExpiryText, formatDay } from './ui';
import { Paged } from '../components/ListPager';

/** Detalhe do documento: dados, versões (abrir/baixar/enviar nova), revisão técnica, arquivamento e histórico. */
export function DocumentDrawer({ documentId, onClose }: { documentId: string | null; onClose: () => void }) {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadNotes, setUploadNotes] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [rejectNotes, setRejectNotes] = useState('');

  const { data: doc, isLoading } = useQuery({
    queryKey: ['documents', 'detail', documentId],
    queryFn: () => api.get<DocumentDetail>(`/documents/${documentId}`),
    enabled: !!documentId,
  });

  const refresh = (updated?: DocumentDetail) => {
    if (updated) queryClient.setQueryData(['documents', 'detail', updated.id], updated);
    queryClient.invalidateQueries({ queryKey: ['documents'] });
    queryClient.invalidateQueries({ queryKey: ['enterprise'] });
    queryClient.invalidateQueries({ queryKey: ['audit', 'document'] });
  };

  const upload = useMutation({
    mutationFn: () => uploadDocumentVersion(doc!.id, uploadFile!, uploadNotes),
    onSuccess: (updated) => {
      refresh(updated);
      notifySuccess(`Versão ${updated.currentVersion} enviada`);
      setUploadFile(null);
      setUploadNotes('');
    },
    onError: (e) => notifyError(e, (e as Error).message),
  });

  const review = useMutation({
    mutationFn: (body: { decision: 'APPROVED' | 'REJECTED'; notes?: string }) => api.post<DocumentDetail>(`/documents/${doc!.id}/review`, body),
    onSuccess: (updated) => {
      refresh(updated);
      notifySuccess(updated.status === 'APPROVED' ? 'Documento aprovado' : 'Documento reprovado — voltou para pendências');
      setRejecting(false);
      setRejectNotes('');
    },
    onError: (e) => notifyError(e),
  });

  const archive = useMutation({
    mutationFn: (archived: boolean) => api.post<DocumentDetail>(`/documents/${doc!.id}/${archived ? 'archive' : 'restore'}`),
    onSuccess: (updated) => {
      refresh(updated);
      notifySuccess(updated.archivedAt ? 'Documento arquivado' : 'Documento restaurado');
    },
    onError: (e) => notifyError(e),
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/documents/${doc!.id}`),
    onSuccess: () => {
      refresh();
      notifySuccess('Cadastro excluído');
      onClose();
    },
    onError: (e) => notifyError(e),
  });

  const open = (versionId: string, download: boolean) => openDocumentVersion(doc!.id, versionId, download).catch((e) => notifyError(e));

  const confirmDelete = () =>
    modals.openConfirmModal({
      title: 'Excluir cadastro',
      children: <Text fz="sm">O documento ainda não tem arquivo. O cadastro será excluído (fica registrado no histórico).</Text>,
      labels: { confirm: 'Excluir', cancel: 'Cancelar' },
      confirmProps: { color: 'red' },
      onConfirm: () => remove.mutate(),
    });

  const writable = can('documents.write') && !!doc && !doc.archivedAt;
  const fileError = uploadFile ? checkDocumentFile(uploadFile) : null;

  return (
    <Drawer opened={!!documentId} onClose={onClose} position="right" size="xl" title={<Text fw={700}>Documento</Text>}>
      {isLoading || !doc ? <LoadingBlock /> : (
        <Stack>
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <div>
              <Text fz="lg" fw={700}>{doc.title}</Text>
              <Group gap="xs" mt={4}>
                <DocumentStatusBadge status={doc.status} />
                <Badge variant="outline" color="gray">{doc.category.name}</Badge>
                {doc.archivedAt && <Badge color="gray">Arquivado</Badge>}
              </Group>
            </div>
            {can('documents.write') && (
              <Group gap="xs" wrap="nowrap">
                {writable && <Button variant="default" size="xs" leftSection={<IconPencil size={14} />} onClick={() => setEditing(true)}>Editar</Button>}
                <Menu position="bottom-end" withinPortal>
                  <Menu.Target><ActionIcon variant="subtle" aria-label="Mais ações"><IconDots size={16} /></ActionIcon></Menu.Target>
                  <Menu.Dropdown>
                    {doc.archivedAt ? (
                      <Menu.Item leftSection={<IconArchiveOff size={14} />} onClick={() => archive.mutate(false)}>Restaurar</Menu.Item>
                    ) : (
                      <Menu.Item leftSection={<IconArchive size={14} />} onClick={() => archive.mutate(true)}>Arquivar</Menu.Item>
                    )}
                    {doc.currentVersion === 0 && (
                      <Menu.Item color="red" leftSection={<IconTrash size={14} />} onClick={confirmDelete}>Excluir cadastro</Menu.Item>
                    )}
                  </Menu.Dropdown>
                </Menu>
              </Group>
            )}
          </Group>

          {doc.status === 'REJECTED' && doc.versions[0]?.reviewNotes && (
            <Alert color="red" variant="light" title={`Versão ${doc.versions[0].version} reprovada`}>
              <Text fz="sm">{doc.versions[0].reviewNotes}</Text>
              <Text fz="xs" c="dimmed" mt={4}>{doc.versions[0].reviewedBy?.name} · {formatDateTime(doc.versions[0].reviewedAt)} — envie uma nova versão corrigida.</Text>
            </Alert>
          )}

          <Card withBorder padding="md">
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <Field label="Cliente">
                {can('clients.read') ? <Anchor component={Link} to={`/clientes/${doc.client.id}`} fz="sm">{doc.client.tradeName || doc.client.name}</Anchor> : doc.client.tradeName || doc.client.name}
              </Field>
              <Field label="Empreendimento">
                {doc.enterprise ? <Anchor component={Link} to={`/empreendimentos/${doc.enterprise.id}?aba=documentos`} fz="sm">{doc.enterprise.name}</Anchor> : 'Documento do cliente'}
              </Field>
              {(doc.process || doc.license) && (
                <>
                  <Field label="Processo">
                    {doc.process && <Anchor component={Link} to={`/licenciamento/processos/${doc.process.id}`} fz="sm">{doc.process.title}</Anchor>}
                  </Field>
                  <Field label="Licença">
                    {doc.license && <Anchor component={Link} to={`/licenciamento?aba=licencas&licenca=${doc.license.id}`} fz="sm">{doc.license.number}</Anchor>}
                  </Field>
                </>
              )}
              <Field label="Número / protocolo">{doc.number}</Field>
              <Field label="Órgão / emissor">{doc.issuer}</Field>
              <Field label="Emissão">{doc.issuedAt && formatDay(doc.issuedAt)}</Field>
              <div>
                <Text fz="xs" c="dimmed" tt="uppercase" fw={600}>Validade</Text>
                <ExpiryText value={doc.expiresAt} />
              </div>
              <Field label="Prazo (pendência)">{doc.dueDate && formatDay(doc.dueDate)}</Field>
              <Field label="Responsável">{doc.responsible?.name}</Field>
            </SimpleGrid>
            {doc.description && (<><Divider my="sm" /><Field label="Observações">{doc.description}</Field></>)}
          </Card>

          {can('documents.review') && doc.status === 'RECEIVED' && !doc.archivedAt && (
            <Card withBorder padding="md" bg="var(--mantine-color-blue-light)">
              <Group justify="space-between">
                <div>
                  <Text fw={600}>Revisão técnica</Text>
                  <Text fz="sm" c="dimmed">Confira a versão {doc.currentVersion} e registre o resultado.</Text>
                </div>
                <Group gap="xs">
                  <Button color="red" variant="light" leftSection={<IconX size={16} />} onClick={() => setRejecting(true)}>Reprovar</Button>
                  <Button color="forest" leftSection={<IconCheck size={16} />} loading={review.isPending} onClick={() => review.mutate({ decision: 'APPROVED' })}>Aprovar</Button>
                </Group>
              </Group>
            </Card>
          )}

          <Tabs defaultValue="versoes" keepMounted={false}>
            <Tabs.List>
              <Tabs.Tab value="versoes">Arquivos ({doc.versions.length})</Tabs.Tab>
              {can('audit.read') && <Tabs.Tab value="historico">Histórico</Tabs.Tab>}
            </Tabs.List>

            <Tabs.Panel value="versoes" pt="md">
              <Stack>
                {writable && (
                  <Card withBorder padding="sm">
                    {!uploadFile ? (
                      <Group justify="space-between">
                        <Text fz="sm" c="dimmed">{doc.currentVersion ? 'Substituir por uma nova versão (as anteriores são preservadas).' : 'Este documento ainda não tem arquivo.'}</Text>
                        <FileButton onChange={setUploadFile} accept={DOCUMENT_ACCEPT}>
                          {(props) => <Button {...props} size="xs" leftSection={<IconUpload size={14} />}>{doc.currentVersion ? 'Enviar nova versão' : 'Enviar arquivo'}</Button>}
                        </FileButton>
                      </Group>
                    ) : (
                      <Stack gap="xs">
                        <Text fz="sm"><b>{uploadFile.name}</b> · {formatBytes(uploadFile.size)}</Text>
                        {fileError && <Text fz="sm" c="red">{fileError}</Text>}
                        {doc.currentVersion > 0 && (
                          <Textarea placeholder="O que mudou nesta versão? (opcional)" autosize minRows={1} maxLength={1000} value={uploadNotes} onChange={(e) => setUploadNotes(e.currentTarget.value)} />
                        )}
                        <Group justify="flex-end" gap="xs">
                          <Button variant="default" size="xs" onClick={() => { setUploadFile(null); setUploadNotes(''); }} disabled={upload.isPending}>Cancelar</Button>
                          <Button size="xs" onClick={() => upload.mutate()} loading={upload.isPending} disabled={!!fileError}>Enviar versão {doc.currentVersion + 1}</Button>
                        </Group>
                      </Stack>
                    )}
                  </Card>
                )}
                <Paged items={doc.versions.map((v, i) => ({ v, i }))} noun={['arquivo', 'arquivos']} resetOn={[doc.id]}>{(rows) => rows.map(({ v, i }) => (
                  <Card withBorder padding="sm" key={v.id} opacity={i === 0 ? 1 : 0.85}>
                    <Group justify="space-between" wrap="nowrap" align="flex-start">
                      <div style={{ minWidth: 0 }}>
                        <Group gap="xs">
                          <Badge variant={i === 0 ? 'filled' : 'light'} color="gray" size="sm">V{v.version}</Badge>
                          <Text fz="sm" fw={600} truncate>{v.fileName}</Text>
                          {v.reviewDecision === 'APPROVED' && <Badge size="xs" color="forest" variant="light">aprovada</Badge>}
                          {v.reviewDecision === 'REJECTED' && <Badge size="xs" color="red" variant="light">reprovada</Badge>}
                        </Group>
                        <Text fz="xs" c="dimmed" mt={2}>
                          {v.sizeBytes != null && `${formatBytes(v.sizeBytes)} · `}{formatDateTime(v.uploadedAt)}{v.uploadedBy && ` · ${v.uploadedBy.name}`}
                        </Text>
                        {v.notes && <Text fz="xs" mt={2}>{v.notes}</Text>}
                        {v.reviewDecision && (
                          <Text fz="xs" c="dimmed" mt={2}>
                            Revisão: {v.reviewedBy?.name} · {formatDateTime(v.reviewedAt)}{v.reviewNotes && i > 0 ? ` — ${v.reviewNotes}` : ''}
                          </Text>
                        )}
                        {v.checksum && <Tooltip label={`SHA-256 ${v.checksum}`}><Text fz={10} c="dimmed" ff="monospace" mt={2}>SHA-256 {v.checksum.slice(0, 16)}…</Text></Tooltip>}
                      </div>
                      <Group gap={4} wrap="nowrap">
                        <Tooltip label="Abrir"><ActionIcon variant="subtle" onClick={() => open(v.id, false)} aria-label={`Abrir versão ${v.version}`}><IconExternalLink size={16} /></ActionIcon></Tooltip>
                        <Tooltip label="Baixar"><ActionIcon variant="subtle" onClick={() => open(v.id, true)} aria-label={`Baixar versão ${v.version}`}><IconDownload size={16} /></ActionIcon></Tooltip>
                      </Group>
                    </Group>
                  </Card>
                ))}</Paged>
              </Stack>
            </Tabs.Panel>

            {can('audit.read') && (
              <Tabs.Panel value="historico" pt="md"><AuditTimeline entityType="document" entityId={doc.id} /></Tabs.Panel>
            )}
          </Tabs>
          <Text fz="xs" c="dimmed">Cadastrado em {formatDateTime(doc.createdAt)}{doc.createdBy && ` por ${doc.createdBy.name}`}</Text>
        </Stack>
      )}

      <DocumentFormModal opened={editing} onClose={() => setEditing(false)} doc={doc} onSaved={(d) => refresh(d)} />

      <Modal opened={rejecting} onClose={() => setRejecting(false)} title="Reprovar documento">
        <Stack>
          <Textarea
            label="Motivo" withAsterisk data-autofocus autosize minRows={3} maxLength={2000}
            placeholder="Ex.: cópia ilegível, documento vencido, falta a última página"
            value={rejectNotes} onChange={(e) => setRejectNotes(e.currentTarget.value)}
          />
          <Text fz="xs" c="dimmed">O documento volta para as pendências até receber uma nova versão.</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setRejecting(false)}>Cancelar</Button>
            <Button color="red" loading={review.isPending} disabled={rejectNotes.trim().length < 3} onClick={() => review.mutate({ decision: 'REJECTED', notes: rejectNotes.trim() })}>Reprovar</Button>
          </Group>
        </Stack>
      </Modal>
    </Drawer>
  );
}
