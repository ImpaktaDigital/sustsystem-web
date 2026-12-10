import { Anchor, Button, Card, Group, Image, Modal, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconExternalLink } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client';
import type { EnterprisePhoto } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { EmptyState, LoadingBlock } from '../../components/common';
import { formatDateTime } from '../../lib/masks';
import { Paged } from '../../components/ListPager';

/**
 * Fotos do empreendimento: as dos levantamentos de campo aprovados para ele. Os arquivos ficam no object storage;
 * os links são temporários e renovados a cada abertura da aba.
 */
export function PhotosPanel({ enterpriseId }: { enterpriseId: string }) {
  const { can } = useAuth();
  const [photo, setPhoto] = useState<EnterprisePhoto | null>(null);
  const { data = [], isLoading } = useQuery({
    queryKey: ['enterprise-photos', enterpriseId],
    queryFn: () => api.get<EnterprisePhoto[]>(`/enterprises/${enterpriseId}/photos`),
    staleTime: 10 * 60 * 1000, // links válidos por 1 h
  });

  const groups = useMemo(() => {
    const bySurvey = new Map<string, { survey: EnterprisePhoto['survey']; photos: EnterprisePhoto[] }>();
    for (const p of data) {
      const g = bySurvey.get(p.survey.id) ?? { survey: p.survey, photos: [] };
      g.photos.push(p);
      bySurvey.set(p.survey.id, g);
    }
    return [...bySurvey.values()];
  }, [data]);

  if (isLoading) return <LoadingBlock />;
  if (!data.length) {
    return (
      <Card withBorder>
        <EmptyState>Nenhuma foto ainda. As fotos tiradas no app entram aqui quando o levantamento é aprovado para este empreendimento.</EmptyState>
      </Card>
    );
  }

  return (
    <Stack>
      <Paged items={groups} noun={['levantamento com fotos', 'levantamentos com fotos']}>{(pageGroups) => pageGroups.map(({ survey, photos }) => (
        <Card withBorder padding="md" key={survey.id}>
          <Group justify="space-between" mb="sm">
            <div>
              <Text fw={600}>{survey.title}</Text>
              <Text fz="xs" c="dimmed">
                {photos.length} foto(s) · levantamento de {formatDateTime(survey.startedAt)}{survey.collectedBy && ` por ${survey.collectedBy.name}`}
              </Text>
            </div>
            {can('surveys.collect') && <Anchor component={Link} to={`/levantamentos/${survey.id}`} fz="xs">Ver levantamento</Anchor>}
          </Group>
          <SimpleGrid cols={{ base: 2, sm: 4, lg: 6 }}>
            {photos.map((p) => (
              <div key={p.id} style={{ cursor: 'pointer' }} onClick={() => setPhoto(p)}>
                <Image src={p.url} radius="sm" h={110} fit="cover" alt={p.caption ?? p.feature?.name ?? 'Foto do empreendimento'} />
                <Text fz="xs" lineClamp={1}>{p.caption ?? p.feature?.name ?? '—'}</Text>
              </div>
            ))}
          </SimpleGrid>
        </Card>
      ))}</Paged>

      <Modal opened={!!photo} onClose={() => setPhoto(null)} size="xl" title={photo?.caption ?? photo?.feature?.name ?? 'Foto'}>
        {photo && (
          <>
            <Image src={photo.url} alt={photo.caption ?? 'Foto'} radius="sm" />
            <Group justify="space-between" mt="xs" wrap="nowrap" align="flex-start">
              <Text fz="xs" c="dimmed">
                {formatDateTime(photo.takenAt)}
                {photo.feature && ` · ${photo.feature.name}`}
                {photo.latitude != null && ` · ${photo.latitude.toFixed(6)}, ${photo.longitude?.toFixed(6)}`}
                {photo.accuracyM != null && ` (±${photo.accuracyM} m)`}
                {photo.heading != null && ` · direção ${Math.round(photo.heading)}°`}
              </Text>
              <Button component="a" href={photo.url} target="_blank" rel="noopener" size="xs" variant="light" leftSection={<IconExternalLink size={14} />}>
                Original
              </Button>
            </Group>
          </>
        )}
      </Modal>
    </Stack>
  );
}
