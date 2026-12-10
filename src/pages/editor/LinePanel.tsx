import { ActionIcon, Badge, Button, Group, Select, Stack, Table, Text, Textarea, TextInput, Tooltip } from '@mantine/core';
import { IconArchive, IconArchiveOff, IconArrowsExchange, IconDeviceFloppy, IconPlus, IconPointer, IconTrash, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import type { AreaSourceMethod, LineType, MapLine } from '../../api/types';
import { SOURCE_METHOD_LABELS } from '../../api/types';
import { LineSample } from '../../components/LineSample';
import { axisLabels, crsLabel, formatPair, parsePair, type Crs } from '../../lib/crs';
import { formatMeters, lineLength, segment, type LngLat } from '../../lib/geodesy';
import { formatDateTime } from '../../lib/masks';
import { formatAzimuth } from './VertexTable';

export interface LineForm {
  lineTypeId: string;
  name: string;
  notes: string;
  /** null = ponto ainda sem coordenadas (entrada por coordenadas). */
  points: Array<LngLat | null>;
  sourceMethod: AreaSourceMethod;
}

/** Sugestão de rótulo: L-01, L-02... */
export function suggestLineName(existing: MapLine[]) {
  return `L-${String(existing.length + 1).padStart(2, '0')}`;
}

interface Props {
  line: MapLine | null;
  form: LineForm;
  onChange: (form: LineForm) => void;
  types: LineType[];
  crs: Crs;
  canWrite: boolean;
  saving: boolean;
  drawing: boolean;
  onContinueOnMap: () => void;
  onSave: () => void;
  onCancel: () => void;
  onArchive: (archive: boolean) => void;
}

function PointRow({ index, total, point, crs, disabled, onCommit, onRemove }: {
  index: number; total: number; point: LngLat | null; crs: Crs; disabled: boolean;
  onCommit: (p: LngLat) => void; onRemove: (() => void) | null;
}) {
  const [text, setText] = useState<[string, string]>(() => (point ? formatPair(point, crs) : ['', '']));
  const [error, setError] = useState(false);
  useEffect(() => { setText(point ? formatPair(point, crs) : ['', '']); setError(false); }, [point, crs]);
  const commit = () => {
    if (!text[0].trim() && !text[1].trim()) return;
    const p = parsePair(text[0], text[1], crs);
    if (!p) return setError(true);
    setError(false);
    if (!point || p[0] !== point[0] || p[1] !== point[1]) onCommit(p);
  };
  const [la, lb] = axisLabels(crs);
  const label = index === 0 ? 'Ponto 1 (início)' : index === total - 1 ? `Ponto ${index + 1} (fim)` : `Ponto ${index + 1}`;
  return (
    <div>
      <Group justify="space-between" gap={4}>
        <Text fz="xs" fw={600}>{label}</Text>
        {onRemove && !disabled && (
          <Tooltip label="Remover ponto"><ActionIcon size="xs" variant="subtle" color="red" onClick={onRemove} aria-label={`Remover ponto ${index + 1}`}><IconTrash size={12} /></ActionIcon></Tooltip>
        )}
      </Group>
      <Group gap={6} grow>
        <TextInput size="xs" ff="monospace" aria-label={`${la} do ponto ${index + 1}`} placeholder={la} value={text[0]} error={error} disabled={disabled}
          onChange={(e) => setText([e.currentTarget.value, text[1]])} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
        <TextInput size="xs" ff="monospace" aria-label={`${lb} do ponto ${index + 1}`} placeholder={lb} value={text[1]} error={error} disabled={disabled}
          onChange={(e) => setText([text[0], e.currentTarget.value])} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
      </Group>
    </div>
  );
}

/** Painel da linha (nova ou selecionada): tipo, rótulo, pontos (no sistema escolhido), trechos e comprimento. */
export function LinePanel({ line, form, onChange, types, crs, canWrite, saving, drawing, onContinueOnMap, onSave, onCancel, onArchive }: Props) {
  const isNew = !line;
  const archived = line?.status === 'INACTIVE';
  const editable = canWrite && !archived;
  const type = types.find((t) => t.id === form.lineTypeId) ?? line?.lineType;
  const typeOptions = types.map((t) => ({ value: t.id, label: t.name }));
  if (line && !typeOptions.some((o) => o.value === line.lineTypeId)) typeOptions.push({ value: line.lineTypeId, label: `${line.lineType.name} (inativo)` });

  const filled = form.points.filter((p): p is LngLat => !!p);
  const complete = filled.length === form.points.length && filled.length >= 2;
  const total = lineLength(filled);
  const segments = complete ? filled.slice(1).map((b, i) => ({ i, ...segment(filled[i], b) })) : [];
  const dirty = isNew || !!line && (
    form.lineTypeId !== line.lineTypeId || form.name.trim() !== line.name || form.notes.trim() !== (line.notes ?? '')
    || JSON.stringify(form.points) !== JSON.stringify(line.coordinates)
  );

  const setPoint = (i: number, p: LngLat) => onChange({ ...form, points: form.points.map((c, j) => (j === i ? p : c)), sourceMethod: 'VERTEX_LIST' });
  const removePoint = (i: number) => onChange({ ...form, points: form.points.filter((_, j) => j !== i) });
  const [la, lb] = axisLabels(crs);

  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Group gap={8} wrap="nowrap">
          {type && <LineSample type={type} length={34} />}
          <div>
            <Text fw={700}>{isNew ? 'Nova linha' : line.name}</Text>
            <Text fz="xs" c="dimmed">{type?.name}</Text>
          </div>
        </Group>
        {archived && <Badge color="red" variant="light">Arquivada</Badge>}
      </Group>

      <Select
        label="Tipo" size="xs" data={typeOptions} value={form.lineTypeId} disabled={!editable} searchable allowDeselect={false}
        onChange={(v) => v && onChange({ ...form, lineTypeId: v })}
        renderOption={({ option }) => {
          const t = types.find((x) => x.id === option.value);
          return <Group gap={8} wrap="nowrap">{t && <LineSample type={t} />}<Text fz="sm">{option.label}</Text></Group>;
        }}
      />
      <TextInput label="Rótulo" description="Aparece ao longo da linha na planta" size="xs" withAsterisk value={form.name} disabled={!editable} onChange={(e) => onChange({ ...form, name: e.currentTarget.value })} />
      <Textarea label="Observações" size="xs" autosize minRows={1} value={form.notes} disabled={!editable} onChange={(e) => onChange({ ...form, notes: e.currentTarget.value })} />

      <div>
        <Group justify="space-between" mb={4}>
          <Text fz="xs" fw={500}>Pontos <Text span c="dimmed" fz="xs">({crsLabel(crs)} — {la} / {lb})</Text></Text>
        </Group>
        <Stack gap={6}>
          {form.points.map((p, i) => (
            <PointRow key={i} index={i} total={form.points.length} point={p} crs={crs} disabled={!editable}
              onCommit={(pt) => setPoint(i, pt)} onRemove={form.points.length > 2 ? () => removePoint(i) : null} />
          ))}
        </Stack>
        {editable && (
          <Group gap="xs" mt={6}>
            <Button size="compact-xs" variant="subtle" leftSection={<IconPlus size={12} />} onClick={() => onChange({ ...form, points: [...form.points, null] })}>Ponto por coordenadas</Button>
            <Button size="compact-xs" variant={drawing ? 'filled' : 'subtle'} leftSection={<IconPointer size={12} />} onClick={onContinueOnMap} disabled={!complete && filled.length !== form.points.length}>
              {drawing ? 'Clicando no mapa… (Enter conclui)' : 'Acrescentar no mapa'}
            </Button>
            {complete && (
              <Tooltip label="Inverter o sentido (início ↔ fim)">
                <ActionIcon size="sm" variant="subtle" onClick={() => onChange({ ...form, points: [...form.points].reverse() })} aria-label="Inverter sentido"><IconArrowsExchange size={14} /></ActionIcon>
              </Tooltip>
            )}
          </Group>
        )}
        {editable && <Text fz="xs" c="dimmed" mt={4}>Os pontos também podem ser arrastados no mapa.</Text>}
      </div>

      {complete && (
        <div>
          {segments.length > 1 && (
            <Table fz="xs" striped={false} highlightOnHover={false} withRowBorders={false} verticalSpacing={2} mb={4}>
              <Table.Thead><Table.Tr><Table.Th>Trecho</Table.Th><Table.Th ta="right">Distância</Table.Th><Table.Th ta="right">Azimute</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>
                {segments.map((sg) => (
                  <Table.Tr key={sg.i}>
                    <Table.Td>{sg.i + 1} → {sg.i + 2}</Table.Td>
                    <Table.Td ta="right" ff="monospace">{formatMeters(sg.distanceM)}</Table.Td>
                    <Table.Td ta="right" ff="monospace">{formatAzimuth(sg.azimuth)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
          <Group gap="lg">
            <div>
              <Text fz="xs" c="dimmed">Comprimento</Text>
              <Text fw={700} ff="monospace">{formatMeters(total)}</Text>
            </div>
            {segments.length === 1 && (
              <div>
                <Text fz="xs" c="dimmed">Azimute (1 → 2)</Text>
                <Text fw={700} ff="monospace">{formatAzimuth(segments[0].azimuth)}</Text>
              </div>
            )}
          </Group>
        </div>
      )}

      {line && (
        <Text fz="xs" c="dimmed">
          {SOURCE_METHOD_LABELS[line.sourceMethod]}{line.coordinateSystem ? ` · ${line.coordinateSystem}` : ''} · atualizada em {formatDateTime(line.updatedAt)}
        </Text>
      )}

      {editable && (
        <Group justify="space-between">
          {line ? <Button size="xs" variant="subtle" color="red" leftSection={<IconArchive size={14} />} onClick={() => onArchive(true)}>Arquivar</Button> : <span />}
          <Group gap="xs">
            <Button size="xs" variant="default" leftSection={<IconX size={14} />} onClick={onCancel}>{isNew ? 'Cancelar' : 'Fechar'}</Button>
            <Button size="xs" leftSection={<IconDeviceFloppy size={14} />} loading={saving} disabled={!dirty || !form.name.trim() || !complete} onClick={onSave}>
              {isNew ? 'Salvar linha' : 'Salvar'}
            </Button>
          </Group>
        </Group>
      )}
      {canWrite && archived && (
        <Button size="xs" variant="light" leftSection={<IconArchiveOff size={14} />} onClick={() => onArchive(false)}>Restaurar linha</Button>
      )}
    </Stack>
  );
}
