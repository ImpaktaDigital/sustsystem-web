import { Stack, Text, Timeline } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { AuditLog, Paginated } from '../api/types';
import { formatDateTime } from '../lib/masks';
import { PROCESS_EVENT_LABELS, STAGE_STATUS_LABELS, type ProcessEventKind, type StageStatus } from '../lib/shared';
import { EmptyState, LoadingBlock } from './common';
import { ListPager } from './ListPager';
import { usePaging } from '../lib/paging';

const ACTION_LABELS: Record<string, string> = {
  create: 'Cadastro criado',
  update: 'Dados alterados',
  update_branding: 'Identidade visual alterada',
  activate: 'Reativado',
  deactivate: 'Desativado',
  add_contact: 'Contato adicionado',
  update_contact: 'Contato alterado',
  remove_contact: 'Contato removido',
  set_assignments: 'Equipe atribuída alterada',
  area_create: 'Área delimitada',
  area_version: 'Nova versão de área',
  area_validate: 'Versão de área validada',
  area_update: 'Dados de área alterados',
  area_archive: 'Área arquivada',
  area_restore: 'Área restaurada',
  areas_export: 'Áreas exportadas',
  element_create: 'Elemento pontual cadastrado',
  element_update: 'Elemento pontual alterado',
  element_archive: 'Elemento pontual arquivado',
  element_restore: 'Elemento pontual restaurado',
  plant_issue: 'Planta emitida',
  survey_approve: 'Levantamento de campo aprovado',
  upload: 'Arquivo enviado',
  approve: 'Aprovado na revisão',
  reject: 'Reprovado na revisão',
  archive: 'Arquivado',
  restore: 'Restaurado',
  delete: 'Excluído',
  status: 'Situação alterada',
  stage_add: 'Etapa adicionada',
  stage_update: 'Etapa atualizada',
  stage_remove: 'Etapa removida',
  stages_reorder: 'Etapas reordenadas',
  event_add: 'Trâmite registrado',
  event_update: 'Trâmite alterado',
  event_remove: 'Trâmite removido',
  license_add: 'Licença registrada',
  license_remove: 'Licença excluída',
  superseded: 'Substituída por renovação',
};

const FIELD_LABELS: Record<string, string> = {
  name: 'nome', tradeName: 'nome fantasia', email: 'e-mail', phone: 'telefone', notes: 'observações',
  street: 'logradouro', number: 'número', city: 'município', state: 'UF', zipCode: 'CEP', district: 'bairro',
  latitude: 'latitude', longitude: 'longitude', responsibleUserId: 'responsável', type: 'tipo', code: 'identificação',
  totalAreaM2: 'área total', builtAreaM2: 'área construída', carNumber: 'CAR', activities: 'atividades',
  mainCnae: 'CNAE principal', secondaryCnaes: 'CNAEs secundários',
  title: 'título', description: 'observações', issuer: 'emissor', issuedAt: 'emissão', expiresAt: 'validade', dueDate: 'prazo',
  categoryId: 'categoria', enterpriseId: 'empreendimento', processId: 'processo', licenseId: 'licença',
  licenseTypeId: 'tipo de licença', agencyId: 'órgão', processNumber: 'número do processo', openedAt: 'abertura', filedAt: 'protocolo',
  deadline: 'prazo', renewalNoticeDays: 'antecedência de renovação', status: 'situação',
};

function describe(log: AuditLog) {
  const d = log.details ?? {};
  if (log.action === 'update') {
    const fields = Object.keys(d).map((k) => FIELD_LABELS[k] ?? k);
    return fields.length ? `Campos: ${fields.join(', ')}` : null;
  }
  if (log.action === 'areas_export') return `${String(d.format).toUpperCase()} — versões ${d.source === 'validated' ? 'validadas' : 'atuais'} (${d.count} área(s))`;
  if (log.action === 'survey_approve') return `${String(d.name)} — ${d.areas} área(s), ${d.elements} elemento(s)`;
  if (log.action === 'status') return `${String(d.from)} → ${String(d.to)}`;
  if (log.action === 'stage_update' && d.to) {
    return `${String(d.name)}: ${STAGE_STATUS_LABELS[d.from as StageStatus] ?? d.from} → ${STAGE_STATUS_LABELS[d.to as StageStatus] ?? d.to}`;
  }
  if (log.action.startsWith('event_')) {
    const kind = PROCESS_EVENT_LABELS[d.kind as ProcessEventKind] ?? '';
    return `${kind}${d.protocolNumber ? ` nº ${String(d.protocolNumber)}` : ''}`;
  }
  if (log.entityType === 'document') {
    if (log.action === 'upload') return `Versão ${d.version} — ${String(d.fileName)}`;
    if (log.action === 'approve') return `Versão ${d.version}`;
    if (log.action === 'reject') return `Versão ${d.version}${d.notes ? ` — ${String(d.notes)}` : ''}`;
    return null;
  }
  if (log.action === 'plant_issue') return `${String(d.name)} R${String(d.revision).padStart(2, '0')} — ${d.sheet}, 1:${Number(d.scale).toLocaleString('pt-BR')} · RT ${d.responsible}`;
  if (typeof d.areaId === 'string') {
    const ha = typeof d.areaM2 === 'number' ? ` · ${(d.areaM2 / 10_000).toLocaleString('pt-BR', { maximumFractionDigits: 4 })} ha` : '';
    return `${String(d.name)}${typeof d.version === 'number' ? ` — V${d.version}` : ''}${ha}`;
  }
  if (typeof d.name === 'string') return String(d.name);
  return null;
}

/** Histórico de alterações de uma entidade (RF40, US12, US20). */
export function AuditTimeline({ entityType, entityId }: { entityType: string; entityId: string }) {
  const paging = usePaging();
  const { page, pageSize } = paging;
  const { data, isLoading } = useQuery({
    queryKey: ['audit', entityType, entityId, page, pageSize],
    queryFn: () => api.get<Paginated<AuditLog>>('/audit-logs', { entityType, entityId, page, pageSize }),
  });

  if (isLoading) return <LoadingBlock />;
  if (!data?.items.length) return <EmptyState>Nenhum registro no histórico.</EmptyState>;

  return (
    <Stack>
      <Timeline bulletSize={14} lineWidth={2}>
        {data.items.map((log) => (
          <Timeline.Item key={log.id} title={ACTION_LABELS[log.action] ?? log.action}>
            {describe(log) && <Text fz="sm">{describe(log)}</Text>}
            <Text fz="xs" c="dimmed">{formatDateTime(log.createdAt)} · {log.user?.name ?? 'Sistema'}</Text>
          </Timeline.Item>
        ))}
      </Timeline>
      <ListPager paging={paging} total={data.total} noun={['registro', 'registros']} />
    </Stack>
  );
}
