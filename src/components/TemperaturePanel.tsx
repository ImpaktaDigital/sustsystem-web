import { Anchor, Group, ScrollArea, Table, Text } from '@mantine/core';
import { Link } from 'react-router-dom';
import type { EnterpriseTemperatures } from '../api/types';
import { formatTemperature, TEMPERATURE_BANDS, temperatureBand } from '../lib/temperature';

const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const hourMinute = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Legenda da escala de cores usada nas etiquetas do mapa. */
export function TemperatureLegend() {
  return (
    <Group gap="sm" mt="xs" wrap="wrap" aria-label="Legenda de temperatura">
      {TEMPERATURE_BANDS.map((b) => (
        <Group key={b.label} gap={4} wrap="nowrap">
          <span className="temp-swatch" style={{ background: b.bg }} />
          <Text fz="xs" c="dimmed">{b.label}</Text>
        </Group>
      ))}
    </Group>
  );
}

/** Tabela por empreendimento: temperatura agora (MET Norway) e média dos últimos dias publicados pela NASA POWER. */
export function TemperatureTable({ data, names }: { data: EnterpriseTemperatures; names: Map<string, string> }) {
  const rows = data.items
    .filter((i) => names.has(i.id))
    .sort((a, b) => (b.current?.temperature ?? -Infinity) - (a.current?.temperature ?? -Infinity));
  const period = data.items.find((i) => i.climate)?.climate;
  return (
    <>
      <ScrollArea.Autosize mah={360}>
        <Table striped highlightOnHover fz="sm" stickyHeader>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Empreendimento</Table.Th>
              <Table.Th ta="right">Agora</Table.Th>
              <Table.Th ta="right">{period ? `Média NASA (${dayMonth(period.from)}–${dayMonth(period.to)})` : 'Média NASA'}</Table.Th>
              <Table.Th ta="right">Mín. – máx.</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((i) => (
              <Table.Tr key={i.id}>
                <Table.Td>
                  <Anchor component={Link} to={`/empreendimentos/${i.id}`} c="dark" fz="sm" lineClamp={1}>{names.get(i.id)}</Anchor>
                </Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                  {i.current ? (
                    <Group gap={6} justify="flex-end" wrap="nowrap">
                      <span className="temp-swatch" style={{ background: temperatureBand(i.current.temperature).bg }} />
                      <Text fz="sm" fw={600}>{formatTemperature(i.current.temperature, true)}</Text>
                    </Group>
                  ) : <Text fz="sm" c="dimmed">—</Text>}
                </Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>{i.climate ? formatTemperature(i.climate.mean, true) : <Text span c="dimmed">—</Text>}</Table.Td>
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                  {i.climate ? `${formatTemperature(i.climate.min, true)} – ${formatTemperature(i.climate.max, true)}` : <Text span c="dimmed">—</Text>}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </ScrollArea.Autosize>
      <Text fz="xs" c="dimmed" mt="xs">
        {'Agora: '}
        <Anchor href={data.sources.current.url} target="_blank" rel="noreferrer" fz="xs">{data.sources.current.name}</Anchor>
        {` (${data.sources.current.license}), temperatura do ar a 2 m, atualizada às ${hourMinute(data.generatedAt)}. Média: `}
        <Anchor href={data.sources.climate.url} target="_blank" rel="noreferrer" fz="xs">{data.sources.climate.name}</Anchor>
        {' — a NASA publica com alguns dias de atraso, por isso a média é dos últimos dias já disponíveis; grade de ~50 km (temperatura da região, não do terreno).'}
        {data.truncated ? ' Mostrando os primeiros 200 empreendimentos.' : ''}
      </Text>
    </>
  );
}
