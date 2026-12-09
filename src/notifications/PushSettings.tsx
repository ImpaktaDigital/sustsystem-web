import { ActionIcon, Alert, Badge, Button, Card, Group, Select, Stack, Switch, Text, Title, Tooltip } from '@mantine/core';
import { IconBellRinging, IconBrowser, IconDeviceMobile, IconSend, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { NotificationPreferences, PushDevice } from '../api/types';
import { LoadingBlock } from '../components/common';
import { notifyError, notifySuccess } from '../components/notify';
import { PUSH_CRITICAL_REMINDER_HOURS, quietLabel } from '../lib/shared';
import { enablePush, pushStatus, releasePush, thisDeviceId, type PushStatus } from './push';

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, '0')}h` }));

const STATUS_TEXT: Record<PushStatus, string> = {
  on: 'Este navegador recebe os avisos na hora, mesmo com a aba fechada.',
  off: 'Este navegador ainda não recebe push.',
  denied: 'O navegador bloqueou as notificações deste site. Libere no cadeado ao lado do endereço e recarregue a página.',
  unsupported: 'Este navegador não oferece push. No iPhone, adicione o site à tela de início para receber.',
  unconfigured: 'O push no navegador ainda não foi configurado no servidor.',
};

type PrefsPatch = Partial<Pick<NotificationPreferences, 'pushEnabled' | 'quietHours' | 'quietStart' | 'quietEnd'>>;

/** Push instantâneo: este navegador, silêncio noturno e aparelhos cadastrados (celulares e navegadores). */
export function PushSettings() {
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ['push', 'status'], queryFn: pushStatus, staleTime: Infinity });
  const prefs = useQuery({ queryKey: ['notifications', 'preferences'], queryFn: () => api.get<NotificationPreferences>('/notifications/preferences') });
  const devices = useQuery({ queryKey: ['push', 'devices'], queryFn: () => api.get<PushDevice[]>('/notifications/devices') });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['push'] });
  };
  const activate = useMutation({
    mutationFn: enablePush,
    onSuccess: (s) => {
      queryClient.setQueryData(['push', 'status'], s);
      void queryClient.invalidateQueries({ queryKey: ['push', 'devices'] });
      if (s === 'on') notifySuccess('Notificações ativadas neste navegador');
    },
    onError: (e) => notifyError(e),
  });
  const save = useMutation({
    mutationFn: (body: PrefsPatch) => api.put<NotificationPreferences>('/notifications/preferences', body),
    onSuccess: (data) => queryClient.setQueryData(['notifications', 'preferences'], data),
    onError: (e) => notifyError(e),
  });
  const remove = useMutation({
    // Remover este navegador também cancela a inscrição (senão ele se cadastraria de novo na próxima entrada).
    mutationFn: async (id: string) => (id === thisDeviceId() ? releasePush() : api.delete(`/notifications/devices/${id}`)),
    onSuccess: () => {
      refresh();
      notifySuccess('Aparelho removido');
    },
    onError: (e) => notifyError(e),
  });
  const test = useMutation({
    mutationFn: () => api.post<{ devices: number; delivered: number; errors: string[] }>('/notifications/devices/test'),
    onSuccess: (r) => {
      // Atualiza o último envio de cada aparelho (e tira da lista os que o serviço recusou).
      refresh();
      if (r.delivered) notifySuccess(`Teste enviado a ${r.delivered} de ${r.devices} aparelho(s)`);
      else notifyError(new Error(r.devices ? 'Nenhum aparelho aceitou o teste' : 'Nenhum aparelho cadastrado'));
    },
    onError: (e) => notifyError(e),
  });

  const p = prefs.data;
  const s = status.data;

  return (
    <Card withBorder padding="md">
      <Group gap="xs" mb="xs">
        <IconBellRinging size={20} />
        <Title order={4}>Notificações instantâneas</Title>
      </Group>
      {!p || !s ? <LoadingBlock /> : (
        <Stack gap="sm">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Text fz="sm">{STATUS_TEXT[s]}</Text>
            {s === 'on' ? <Badge color="green" variant="light" style={{ flexShrink: 0 }}>Ativo</Badge> : null}
          </Group>
          {s === 'off' && (
            <Button leftSection={<IconBellRinging size={16} />} loading={activate.isPending} onClick={() => activate.mutate()}>
              Ativar neste navegador
            </Button>
          )}

          <Switch
            label="Receber push no celular e no navegador"
            description="Desligado, os avisos continuam na central e no resumo por e-mail."
            checked={p.pushEnabled}
            disabled={save.isPending}
            onChange={(e) => save.mutate({ pushEnabled: e.currentTarget.checked })}
          />
          <Switch
            label="Silêncio noturno"
            description={`${quietLabel(p.quietStart, p.quietEnd)} (Brasília) só tocam avisos críticos, como prazo vencido. Os demais chegam ao fim do período, agrupados.`}
            checked={p.quietHours}
            disabled={save.isPending || !p.pushEnabled}
            onChange={(e) => save.mutate({ quietHours: e.currentTarget.checked })}
          />
          {p.quietHours && p.pushEnabled && (
            <Group grow>
              <Select label="Início" data={HOURS} value={String(p.quietStart)} allowDeselect={false} onChange={(v) => v && save.mutate({ quietStart: Number(v) })} />
              <Select label="Fim" data={HOURS} value={String(p.quietEnd)} allowDeselect={false} onChange={(v) => v && save.mutate({ quietEnd: Number(v) })} />
            </Group>
          )}
          <Text fz="xs" c="dimmed">
            Aviso crítico não lido recebe um lembrete após {PUSH_CRITICAL_REMINDER_HOURS} h. Quem faz a ação não é avisado dela.
          </Text>

          <Group justify="space-between" mt="xs">
            <Text fz="sm" fw={600}>Aparelhos que recebem</Text>
            <Button size="compact-sm" variant="light" leftSection={<IconSend size={14} />} loading={test.isPending} disabled={!devices.data?.length} onClick={() => test.mutate()}>
              Enviar teste
            </Button>
          </Group>
          {!devices.data ? <LoadingBlock /> : !devices.data.length ? (
            <Alert color="gray" variant="light" p="xs">
              <Text fz="sm">Nenhum aparelho. Ative neste navegador e, no celular, entre no app SustSystem Campo e permita as notificações.</Text>
            </Alert>
          ) : (
            <Stack gap={6}>
              {devices.data.map((d) => (
                <Group key={d.id} justify="space-between" wrap="nowrap">
                  <Group gap="xs" wrap="nowrap">
                    {d.platform === 'ANDROID' ? <IconDeviceMobile size={18} /> : <IconBrowser size={18} />}
                    <div>
                      <Text fz="sm">
                        {d.label ?? (d.platform === 'ANDROID' ? 'Celular' : 'Navegador')}
                        {d.id === thisDeviceId() ? <Text span fz="xs" c="dimmed"> · este navegador</Text> : null}
                      </Text>
                      <Text fz="xs" c="dimmed">
                        {d.lastSuccessAt ? `Último push ${new Date(d.lastSuccessAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : 'Nenhum push ainda'}
                      </Text>
                    </div>
                  </Group>
                  <Tooltip label="Parar de enviar para este aparelho">
                    <ActionIcon variant="subtle" color="red" aria-label="Remover aparelho" loading={remove.isPending && remove.variables === d.id} onClick={() => remove.mutate(d.id)}>
                      <IconTrash size={16} />
                    </ActionIcon>
                  </Tooltip>
                </Group>
              ))}
            </Stack>
          )}
        </Stack>
      )}
    </Card>
  );
}
