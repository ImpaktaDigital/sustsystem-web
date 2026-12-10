import { Anchor, Group, Text } from '@mantine/core';
import { TEMPERATURE_BANDS } from '../lib/temperature';

const hourMinute = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Legenda da camada de temperatura + fonte (a licença CC BY da MET Norway exige a citação). */
export function TemperatureLegend({ source, generatedAt }: { source: { name: string; url: string; license: string }; generatedAt: string }) {
  return (
    <>
      <Group gap="sm" mt="xs" wrap="wrap" aria-label="Legenda de temperatura">
        {TEMPERATURE_BANDS.map((b) => (
          <Group key={b.label} gap={4} wrap="nowrap">
            <span className="temp-swatch" style={{ background: b.bg }} />
            <Text fz="xs" c="dimmed">{b.label}</Text>
          </Group>
        ))}
      </Group>
      <Text fz="xs" c="dimmed" mt={4}>
        {'Temperatura do ar a 2 m agora, atualizada às '}
        {hourMinute(generatedAt)}
        {'. Fonte: '}
        <Anchor href={source.url} target="_blank" rel="noreferrer" fz="xs">{source.name}</Anchor>
        {` (${source.license}). Modelo meteorológico com resolução de ~9 km: mostra a temperatura da região, não a medida no terreno.`}
      </Text>
    </>
  );
}
