import { ActionIcon, Anchor, Button, Card, Divider, Drawer, Group, Menu, SimpleGrid, Stack, Tabs, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconDots, IconPencil, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { LicenseDetail } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { AuditTimeline } from '../components/AuditTimeline';
import { Field, LoadingBlock } from '../components/common';
import { notifyError, notifySuccess } from '../components/notify';
import { DocumentsPanel } from '../documents/DocumentsPanel';
import { ExpiryText, formatDay } from '../documents/ui';
import { formatDateTime } from '../lib/masks';
import { LicenseFormModal } from './LicenseFormModal';
import { LicenseStateBadge, RenewalText } from './ui';

/** Detalhe da licença: dados, prazos, renovação, documentos (arquivo da licença, publicações) e histórico. */
export function LicenseDrawer({ licenseId, onClose, onOpen }: { licenseId: string | null; onClose: () => void; onOpen?: (id: string) => void }) {
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const { data: l, isLoading } = useQuery({
    queryKey: ['licenses', 'detail', licenseId],
    queryFn: () => api.get<LicenseDetail>(`/licenses/${licenseId}`),
    enabled: !!licenseId,
  });

  const remove = useMutation({
    mutationFn: () => api.delete(`/licenses/${l!.id}`),
    onSuccess: () => {
      for (const key of ['licenses', 'processes', 'audit']) queryClient.invalidateQueries({ queryKey: [key] });
      notifySuccess('Licença excluída');
      onClose();
    },
    onError: (e) => notifyError(e),
  });
  const confirmDelete = () =>
    modals.openConfirmModal({
      title: 'Excluir licença',
      children: <Text fz="sm">Use só para cadastro feito por engano. {l?.supersedes && `A licença ${l.supersedes.number} volta a constar como vigente.`} Para licença cancelada ou cassada, edite a situação.</Text>,
      labels: { confirm: 'Excluir', cancel: 'Cancelar' },
      confirmProps: { color: 'red' },
      onConfirm: () => remove.mutate(),
    });

  return (
    <Drawer opened={!!licenseId} onClose={onClose} position="right" size="xl" title={<Text fw={700}>Licença</Text>}>
      {isLoading || !l ? <LoadingBlock /> : (
        <Stack>
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <div>
              <Text fz="lg" fw={700}>{l.number}</Text>
              <Group gap="xs" mt={4}>
                <LicenseStateBadge license={l} />
                {l.licenseType && <Text fz="sm" c="dimmed">{l.licenseType.acronym} — {l.licenseType.name}</Text>}
              </Group>
            </div>
            {can('processes.write') && (
              <Group gap="xs" wrap="nowrap">
                <Button variant="default" size="xs" leftSection={<IconPencil size={14} />} onClick={() => setEditing(true)}>Editar</Button>
                <Menu position="bottom-end" withinPortal>
                  <Menu.Target><ActionIcon variant="subtle" aria-label="Mais ações"><IconDots size={16} /></ActionIcon></Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Item color="red" leftSection={<IconTrash size={14} />} onClick={confirmDelete}>Excluir (cadastro por engano)</Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              </Group>
            )}
          </Group>

          <Card withBorder padding="md">
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <Field label="Empreendimento">
                <Anchor component={Link} to={`/empreendimentos/${l.enterprise.id}?aba=licenciamento`} fz="sm">{l.enterprise.name}</Anchor>
              </Field>
              <Field label="Cliente">{l.client.tradeName || l.client.name}</Field>
              <Field label="Órgão emissor">{l.agency && `${l.agency.acronym} — ${l.agency.name}`}</Field>
              <Field label="Processo">
                {l.process && <Anchor component={Link} to={`/licenciamento/processos/${l.process.id}`} fz="sm">{l.process.title}</Anchor>}
              </Field>
              <Field label="Emissão">{l.issuedAt && formatDay(l.issuedAt)}</Field>
              <div>
                <Text fz="xs" c="dimmed" tt="uppercase" fw={600}>Validade</Text>
                <ExpiryText value={l.expiresAt} />
                <RenewalText license={l} />
              </div>
              {l.supersedes && (
                <Field label="Renova">
                  <Anchor component="button" fz="sm" onClick={() => onOpen?.(l.supersedes!.id)}>{l.supersedes.number}</Anchor>
                </Field>
              )}
              {l.supersededBy && (
                <Field label="Substituída por">
                  <Anchor component="button" fz="sm" onClick={() => onOpen?.(l.supersededBy!.id)}>{l.supersededBy.number}</Anchor>
                </Field>
              )}
            </SimpleGrid>
            {l.notes && (<><Divider my="sm" /><Field label="Observações">{l.notes}</Field></>)}
          </Card>

          <Tabs defaultValue="documentos" keepMounted={false}>
            <Tabs.List>
              {can('documents.read') && <Tabs.Tab value="documentos">Documentos ({l.counts.documents})</Tabs.Tab>}
              {can('audit.read') && <Tabs.Tab value="historico">Histórico</Tabs.Tab>}
            </Tabs.List>
            {can('documents.read') && (
              <Tabs.Panel value="documentos" pt="md"><DocumentsPanel enterpriseId={l.enterprise.id} licenseId={l.id} /></Tabs.Panel>
            )}
            {can('audit.read') && <Tabs.Panel value="historico" pt="md"><AuditTimeline entityType="license" entityId={l.id} /></Tabs.Panel>}
          </Tabs>
          <Text fz="xs" c="dimmed">Cadastrada em {formatDateTime(l.createdAt)}{l.createdBy && ` por ${l.createdBy.name}`}</Text>
        </Stack>
      )}
      {l && <LicenseFormModal opened={editing} onClose={() => setEditing(false)} license={l} enterpriseId={l.enterprise.id} />}
    </Drawer>
  );
}
