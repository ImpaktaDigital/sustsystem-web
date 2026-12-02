import { Alert, Button, FileInput, Group, Modal, Select, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconPaperclip } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { Client, DocumentCategory, DocumentDetail, Enterprise, LicenseItem, Member, Paginated, ProcessItem } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { notifyError, notifySuccess } from '../components/notify';
import { DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES, formatBytes } from '../lib/shared';
import { checkDocumentFile, uploadDocumentVersion } from './files';

interface Props {
  opened: boolean;
  onClose: () => void;
  /** Documento em edição (null = novo). */
  doc?: DocumentDetail | null;
  /** Cliente/empreendimento fixos (cadastro a partir das telas do cliente ou do empreendimento). */
  clientId?: string;
  enterpriseId?: string;
  /** Processo/licença fixos (cadastro a partir da tela do processo ou da licença). */
  processId?: string;
  licenseId?: string;
  onSaved?: (doc: DocumentDetail) => void;
}

interface FormState {
  clientId: string | null;
  enterpriseId: string | null;
  categoryId: string | null;
  title: string;
  number: string;
  issuer: string;
  issuedAt: string;
  expiresAt: string;
  dueDate: string;
  responsibleUserId: string | null;
  processId: string | null;
  licenseId: string | null;
  description: string;
}

const NO_ENTERPRISE = '__client__';
const day = (v: string | null | undefined) => (v ? v.slice(0, 10) : '');

export function DocumentFormModal({ opened, onClose, doc, clientId, enterpriseId, processId, licenseId, onSaved }: Props) {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const editing = !!doc;
  const [form, setForm] = useState<FormState>(emptyForm());
  const [file, setFile] = useState<File | null>(null);
  const [clientSearch, setClientSearch] = useState('');
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    if (!opened) return;
    setFile(null);
    setForm(doc ? {
      clientId: doc.clientId, enterpriseId: doc.enterpriseId, categoryId: doc.categoryId, title: doc.title,
      number: doc.number ?? '', issuer: doc.issuer ?? '', issuedAt: day(doc.issuedAt), expiresAt: day(doc.expiresAt), dueDate: day(doc.dueDate),
      responsibleUserId: doc.responsibleUserId, description: doc.description ?? '', processId: doc.processId, licenseId: doc.licenseId,
    } : { ...emptyForm(), clientId: clientId ?? null, enterpriseId: enterpriseId ?? null, processId: processId ?? null, licenseId: licenseId ?? null });
  }, [opened, doc, clientId, enterpriseId, processId, licenseId]);

  const categoriesQ = useQuery({ queryKey: ['document-categories'], queryFn: () => api.get<DocumentCategory[]>('/document-categories'), enabled: opened });
  const teamQ = useQuery({
    queryKey: ['users', 'team'],
    queryFn: () => api.get<Paginated<Member>>('/users', { status: 'ACTIVE', pageSize: 100 }),
    enabled: opened && can('users.read'),
  });
  // Cliente: escolhido só no cadastro geral (tela Documentos); nas telas do cliente/empreendimento ele é fixo.
  const pickClient = !editing && !clientId && !enterpriseId;
  const clientsQ = useQuery({
    queryKey: ['clients', 'pick', clientSearch],
    queryFn: () => api.get<Paginated<Client>>('/clients', { search: clientSearch || undefined, status: 'ACTIVE', pageSize: 30 }),
    enabled: opened && pickClient && can('clients.read'),
  });
  // Empreendimentos do cliente escolhido (sem `clients.read`, lista os empreendimentos visíveis ao usuário)
  const ownerClient = form.clientId;
  const enterprisesQ = useQuery({
    queryKey: ['enterprises', 'pick', ownerClient ?? 'all'],
    queryFn: () => api.get<Paginated<Enterprise & { client: { id: string; name: string } }>>('/enterprises', { clientId: ownerClient ?? undefined, status: 'ACTIVE', pageSize: 100 }),
    enabled: opened && !enterpriseId && (!!ownerClient || !can('clients.read')),
  });

  // Vínculo opcional com processo/licença do empreendimento (oculto quando vem fixo da tela do processo/licença)
  const showLinks = !!form.enterpriseId && can('processes.read') && !processId && !licenseId;
  const linkProcessesQ = useQuery({
    queryKey: ['processes', 'pick', form.enterpriseId],
    queryFn: () => api.get<Paginated<ProcessItem>>('/processes', { enterpriseId: form.enterpriseId!, pageSize: 100 }),
    enabled: opened && showLinks,
  });
  const linkLicensesQ = useQuery({
    queryKey: ['licenses', 'pick', form.enterpriseId],
    queryFn: () => api.get<Paginated<LicenseItem>>('/licenses', { enterpriseId: form.enterpriseId!, pageSize: 100 }),
    enabled: opened && showLinks,
  });

  const save = useMutation({
    mutationFn: async () => {
      const common = {
        categoryId: form.categoryId, title: form.title.trim(),
        number: form.number.trim() || null, issuer: form.issuer.trim() || null, description: form.description.trim() || null,
        issuedAt: form.issuedAt || null, expiresAt: form.expiresAt || null, dueDate: form.dueDate || null,
        responsibleUserId: form.responsibleUserId,
        processId: form.enterpriseId ? form.processId : null, licenseId: form.enterpriseId ? form.licenseId : null,
      };
      if (doc) return api.patch<DocumentDetail>(`/documents/${doc.id}`, { ...common, enterpriseId: form.enterpriseId });
      const created = await api.post<DocumentDetail>('/documents', {
        ...stripNulls(common), clientId: form.enterpriseId ? undefined : form.clientId, enterpriseId: form.enterpriseId ?? undefined,
      });
      if (!file) return created;
      try {
        return await uploadDocumentVersion(created.id, file);
      } catch (error) {
        notifyError(error, `Documento cadastrado, mas o arquivo não foi enviado: ${(error as Error).message}. Envie-o pela tela do documento.`);
        return created;
      }
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['documents'] });
      queryClient.invalidateQueries({ queryKey: ['enterprise'] });
      notifySuccess(doc ? 'Documento atualizado' : saved.currentVersion ? 'Documento cadastrado com o arquivo' : 'Pendência cadastrada');
      onSaved?.(saved);
      onClose();
    },
    onError: (e) => notifyError(e),
  });

  const fileError = file ? checkDocumentFile(file) : null;
  const team = (teamQ.data?.items ?? []).filter((m) => m.role !== 'CLIENT');
  const enterpriseOptions = [
    ...(can('clients.read') ? [{ value: NO_ENTERPRISE, label: 'Nenhum — documento do cliente' }] : []),
    ...(enterprisesQ.data?.items ?? []).map((e) => ({ value: e.id, label: can('clients.read') || !e.client ? e.name : `${e.name} — ${e.client.name}` })),
  ];
  // Sem clients.read (ex.: técnico), o documento precisa ser de um empreendimento
  const ownerOk = !!form.enterpriseId || (!!form.clientId && can('clients.read'));
  const valid = ownerOk && !!form.categoryId && form.title.trim().length > 0 && !fileError
    && (!form.issuedAt || !form.expiresAt || form.expiresAt >= form.issuedAt);

  return (
    <Modal opened={opened} onClose={onClose} title={doc ? 'Editar documento' : 'Novo documento'} size="lg">
      <Stack>
        {pickClient && can('clients.read') && (
          <Select
            label="Cliente" withAsterisk searchable data-autofocus
            data={(clientsQ.data?.items ?? []).map((c) => ({ value: c.id, label: c.tradeName ? `${c.tradeName} (${c.name})` : c.name }))}
            value={form.clientId} onChange={(v) => setForm((f) => ({ ...f, clientId: v, enterpriseId: null }))}
            searchValue={clientSearch} onSearchChange={setClientSearch}
            nothingFoundMessage={clientsQ.isFetching ? 'Buscando…' : 'Nenhum cliente encontrado'} filter={({ options }) => options}
          />
        )}
        {!enterpriseId && (form.clientId || !can('clients.read')) && (
          <Select
            label="Empreendimento" withAsterisk={!can('clients.read')}
            description={can('clients.read') ? 'Deixe "Nenhum" para documentos do cliente (contrato social, procurações…)' : undefined}
            data={enterpriseOptions} searchable
            value={form.enterpriseId ?? (can('clients.read') ? NO_ENTERPRISE : null)}
            onChange={(v) => setForm((f) => ({ ...f, enterpriseId: v === NO_ENTERPRISE ? null : v, processId: null, licenseId: null }))}
          />
        )}
        {showLinks && (
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Select
              label="Processo de licenciamento" clearable searchable placeholder="Nenhum"
              data={(linkProcessesQ.data?.items ?? []).map((p) => ({ value: p.id, label: p.title }))}
              value={form.processId} onChange={(v) => set('processId', v)}
            />
            <Select
              label="Licença" clearable searchable placeholder="Nenhuma"
              data={(linkLicensesQ.data?.items ?? []).map((l) => ({ value: l.id, label: `${l.number}${l.licenseType ? ` (${l.licenseType.acronym})` : ''}` }))}
              value={form.licenseId} onChange={(v) => set('licenseId', v)}
            />
          </SimpleGrid>
        )}
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <Select
            label="Categoria" withAsterisk searchable
            data={(categoriesQ.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
            value={form.categoryId} onChange={(v) => set('categoryId', v)}
          />
          <TextInput label="Título" withAsterisk placeholder="Ex.: Licença de Operação" value={form.title} onChange={(e) => set('title', e.currentTarget.value)} maxLength={200} />
          <TextInput label="Número / protocolo" placeholder="Ex.: LO 1234/2026" value={form.number} onChange={(e) => set('number', e.currentTarget.value)} maxLength={120} />
          <TextInput label="Órgão / emissor" placeholder="Ex.: CETESB, cartório, laboratório" value={form.issuer} onChange={(e) => set('issuer', e.currentTarget.value)} maxLength={150} />
          <TextInput type="date" label="Emissão" value={form.issuedAt} onChange={(e) => set('issuedAt', e.currentTarget.value)} />
          <TextInput
            type="date" label="Validade" description="Gera alerta de vencimento"
            value={form.expiresAt} onChange={(e) => set('expiresAt', e.currentTarget.value)}
            error={form.issuedAt && form.expiresAt && form.expiresAt < form.issuedAt ? 'Validade anterior à emissão' : undefined}
          />
          <TextInput type="date" label="Prazo para obter / enviar" description="Para pendências (documento ainda sem arquivo)" value={form.dueDate} onChange={(e) => set('dueDate', e.currentTarget.value)} />
          {can('users.read') && (
            <Select
              label="Responsável" clearable searchable description="Quem providencia o documento"
              data={team.map((m) => ({ value: m.id, label: m.name }))}
              value={form.responsibleUserId} onChange={(v) => set('responsibleUserId', v)}
            />
          )}
        </SimpleGrid>
        <Textarea label="Observações" autosize minRows={2} maxLength={2000} value={form.description} onChange={(e) => set('description', e.currentTarget.value)} />
        {!editing && (
          <FileInput
            label="Arquivo" clearable leftSection={<IconPaperclip size={16} />} accept={DOCUMENT_ACCEPT}
            placeholder="Opcional — sem arquivo, o documento fica como pendência"
            description={`PDF, imagens, Office, DWG/DXF, KML/KMZ, ZIP… até ${formatBytes(DOCUMENT_MAX_BYTES)}`}
            value={file} onChange={setFile} error={fileError}
          />
        )}
        {!editing && !file && (
          <Alert variant="light" color="yellow" p="xs">
            <Text fz="sm">Sem arquivo, o documento entra em <b>Pendências</b> até alguém enviar o arquivo.</Text>
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancelar</Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={!valid}>Salvar</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function emptyForm(): FormState {
  return {
    clientId: null, enterpriseId: null, categoryId: null, title: '', number: '', issuer: '', issuedAt: '', expiresAt: '', dueDate: '',
    responsibleUserId: null, description: '', processId: null, licenseId: null,
  };
}

/** No cadastro, campos vazios são omitidos (a API aceita null só na edição, para limpar). */
function stripNulls<T extends Record<string, unknown>>(o: T) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));
}
