import { Badge, Button, Card, Group, Menu, Table, Text } from '@mantine/core';
import { IconDownload, IconFileText, IconFileTypePdf, IconPlus } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import { PLANT_KIND_LABELS, type PlantRecord, type PlantSummary } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { EmptyState, LoadingBlock } from '../../components/common';
import { notifyError, notifySuccess } from '../../components/notify';
import { formatDateTime } from '../../lib/masks';
import { buildPlantPdf } from '../../plants/buildPlantPdf';
import { archivePlantPdf, downloadFromUrl } from '../../plants/archive';
import { plantFileName, savePdf, specFromRecord } from '../../plants/spec';
import { buildPlantReport, REPORT_LABELS } from '../../plants/reports';
import { Paged } from '../../components/ListPager';

const rev = (r: number) => `R${String(r).padStart(2, '0')}`;
const date = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

/** Revisões de planta emitidas para o empreendimento (US58–US66), com novo download do PDF. */
export function PlantsPanel({ enterpriseId }: { enterpriseId: string }) {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['plants', enterpriseId], queryFn: () => api.get<PlantSummary[]>(`/enterprises/${enterpriseId}/plants`) });

  /** Baixa o PDF arquivado; revisões antigas, sem arquivo, são geradas de novo e arquivadas (quem pode emitir). */
  const downloadPdf = async (p: PlantSummary) => {
    if (p.fileUrl) {
      downloadFromUrl(p.fileUrl);
      // o link é temporário: renova a lista para os próximos downloads
      queryClient.invalidateQueries({ queryKey: ['plants', enterpriseId] });
      return;
    }
    setBusy(p.id);
    try {
      const record = await api.get<PlantRecord>(`/plants/${p.id}`);
      // Revisão antiga: sai como foi emitida, sem a logo atual
      const spec = specFromRecord(record, null);
      const bytes = await buildPlantPdf(spec);
      savePdf(bytes, plantFileName(spec));
      if (can('plants.issue')) {
        try {
          await archivePlantPdf(p.id, bytes);
          queryClient.invalidateQueries({ queryKey: ['plants', enterpriseId] });
        } catch {
          // segue sem arquivar; nova tentativa no próximo download
        }
      }
      notifySuccess(`${p.title} ${rev(p.revision)} gerada`);
    } catch (e) {
      notifyError(e, (e as Error).message);
    }
    setBusy(null);
  };

  /** Relatório da planta (memorial, localização e acesso, relevo): gerado do registro da revisão, igual ao da emissão. */
  const downloadReport = async (p: PlantSummary) => {
    setBusy(`report:${p.id}`);
    try {
      const spec = specFromRecord(await api.get<PlantRecord>(`/plants/${p.id}`), null);
      const report = await buildPlantReport(spec);
      savePdf(report.bytes, report.fileName);
      notifySuccess(`${REPORT_LABELS[p.kind]} ${rev(p.revision)} gerado`);
    } catch (e) {
      notifyError(e, (e as Error).message);
    }
    setBusy(null);
  };

  return (
    <Card withBorder padding={0}>
      <Group justify="space-between" p="md">
        <div>
          <Text fw={600}>Plantas emitidas</Text>
          <Text fz="xs" c="dimmed">O PDF é arquivado na emissão. Revisões anteriores ao arquivamento são regeradas a partir do registro.</Text>
        </div>
        {can('plants.issue') && (
          <Menu position="bottom-end" withinPortal>
            <Menu.Target><Button leftSection={<IconPlus size={16} />}>Nova planta</Button></Menu.Target>
            <Menu.Dropdown>
              <Menu.Item component={Link} to={`/empreendimentos/${enterpriseId}/plantas/nova?tipo=delimitacao`}>Planta de delimitação</Menu.Item>
              <Menu.Item component={Link} to={`/empreendimentos/${enterpriseId}/plantas/nova?tipo=percurso`}>Planta de percurso</Menu.Item>
              <Menu.Item component={Link} to={`/empreendimentos/${enterpriseId}/plantas/nova?tipo=relevo`}>Planta de relevo</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
      {isLoading ? <LoadingBlock /> : !data?.length ? <EmptyState>Nenhuma planta emitida.</EmptyState> : (
        <Paged items={data} noun={['planta', 'plantas']} p="md">{(rows) => (
        <Table.ScrollContainer minWidth={760}>
          <Table verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr><Table.Th>Planta</Table.Th><Table.Th>Revisão</Table.Th><Table.Th>Data</Table.Th><Table.Th>Responsável técnico</Table.Th><Table.Th>Folha / escala</Table.Th><Table.Th>Emitida</Table.Th><Table.Th w={170} /></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((p) => (
                <Table.Tr key={p.id}>
                  <Table.Td>
                    <Group gap={6} wrap="nowrap"><IconFileTypePdf size={18} color="var(--mantine-color-red-7)" /><Text fz="sm" fw={600}>{p.title}</Text></Group>
                    {p.title !== PLANT_KIND_LABELS[p.kind] && <Text fz="xs" c="dimmed">{PLANT_KIND_LABELS[p.kind]}</Text>}
                  </Table.Td>
                  <Table.Td>
                    <Badge variant="light">{rev(p.revision)}</Badge>
                    {p.revisionNotes && <Text fz="xs" c="dimmed">{p.revisionNotes}</Text>}
                  </Table.Td>
                  <Table.Td><Text fz="sm">{date(p.issueDate)}</Text></Table.Td>
                  <Table.Td><Text fz="sm">{p.responsibleName}</Text>{p.responsibleCrea && <Text fz="xs" c="dimmed">{p.responsibleCrea}</Text>}</Table.Td>
                  <Table.Td><Text fz="sm">{p.sheetSize} · 1:{p.scaleDenominator.toLocaleString('pt-BR')}</Text></Table.Td>
                  <Table.Td><Text fz="xs">{formatDateTime(p.createdAt)}</Text><Text fz="xs" c="dimmed">{p.issuedBy?.name}</Text></Table.Td>
                  <Table.Td>
                    <Button size="xs" variant="light" leftSection={<IconDownload size={14} />} loading={busy === p.id} onClick={() => downloadPdf(p)}>Baixar PDF</Button>
                    <Button size="xs" variant="subtle" mt={4} leftSection={<IconFileText size={14} />} loading={busy === `report:${p.id}`} onClick={() => downloadReport(p)} title={REPORT_LABELS[p.kind]}>
                      {p.kind === 'DELIMITATION' ? 'Memorial descritivo' : 'Relatório'}
                    </Button>
                    <Text fz={10} c="dimmed" mt={2} title={p.fileUploadedAt ? `Arquivado em ${formatDateTime(p.fileUploadedAt)}` : 'Revisão sem PDF arquivado: o arquivo é gerado novamente a partir do registro'}>
                      {p.fileUploadedAt ? `Arquivado · ${((p.fileSize ?? 0) / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB` : 'PDF não arquivado'}
                    </Text>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        )}</Paged>
      )}
    </Card>
  );
}
