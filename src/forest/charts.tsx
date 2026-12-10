import { Group, SegmentedControl, Table, Text } from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { formatNumber, type DiameterClass, type PhytoRow } from '../lib/shared';

/** Mesma cor de série da paleta validada (azul); série única → sem legenda, rótulos nos eixos. */
const COLOR = '#257de0';
const isTaxon = (key: string) => /^t\d+$/.test(key);

function ChartFrame({ title, hint, chart, table }: { title: string; hint?: string; chart: ReactNode; table: ReactNode }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  return (
    <div>
      <Group justify="space-between" mb={6} wrap="nowrap" align="flex-start">
        <div>
          <Text fw={700} fz="sm">{title}</Text>
          {hint && <Text fz="xs" c="dimmed">{hint}</Text>}
        </div>
        <SegmentedControl size="xs" value={view} onChange={(v) => setView(v as 'chart' | 'table')} data={[{ value: 'chart', label: 'Gráfico' }, { value: 'table', label: 'Tabela' }]} />
      </Group>
      {view === 'chart' ? chart : table}
    </div>
  );
}

const roundedTop = (x: number, yTop: number, w: number, base: number) => {
  const r = Math.min(4, w / 2, (base - yTop) / 2);
  return `M${x},${base} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + w - r} Q${x + w},${yTop} ${x + w},${yTop + r} V${base} Z`;
};

/** Distribuição diamétrica (árvores/ha por classe) — o "J invertido" típico de floresta nativa. */
export function DiameterChart({ classes, unit }: { classes: DiameterClass[]; unit: 'DAP' | 'DNB' }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560, H = 230, pad = { l: 44, r: 8, t: 10, b: 34 };
  const max = Math.max(1, ...classes.map((c) => c.nHa));
  const step = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / step) * step;
  const plotW = W - pad.l - pad.r, plotH = H - pad.t - pad.b;
  const slot = plotW / Math.max(classes.length, 1);
  const barW = Math.max(6, slot - 2); // 2 px de respiro entre barras
  const y = (v: number) => pad.t + plotH - (v / top) * plotH;
  const fmt = (v: number) => formatNumber(v, v < 10 ? 1 : 0);
  const label = (c: DiameterClass) => `${formatNumber(c.from, 0)}–${formatNumber(c.to, 0)}`;
  const hc = hover !== null ? classes[hover] : null;
  return (
    <ChartFrame
      title="Distribuição diamétrica"
      hint={`Árvores por hectare em classes de ${unit} (cm)`}
      chart={
        <div style={{ position: 'relative' }}>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Distribuição diamétrica: árvores por hectare por classe de diâmetro" onMouseLeave={() => setHover(null)}>
            {[0, 0.5, 1].map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={y(t * top)} y2={y(t * top)} stroke="var(--mantine-color-default-border)" />
                <text x={pad.l - 6} y={y(t * top) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{fmt(t * top)}</text>
              </g>
            ))}
            {classes.map((c, i) => {
              const x = pad.l + i * slot + (slot - barW) / 2;
              return (
                <g key={c.from} onMouseEnter={() => setHover(i)}>
                  <rect x={pad.l + i * slot} y={pad.t} width={slot} height={plotH} fill="transparent" />
                  {c.nHa > 0 && <path d={roundedTop(x, y(c.nHa), barW, y(0))} fill={COLOR} opacity={hover === null || hover === i ? 1 : 0.55} />}
                  {(classes.length <= 12 || i % Math.ceil(classes.length / 12) === 0) && (
                    <text x={x + barW / 2} y={H - pad.b + 14} textAnchor="middle" fontSize={10} fill="var(--mantine-color-dimmed)">{label(c)}</text>
                  )}
                </g>
              );
            })}
            <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--mantine-color-gray-5)" />
            <text x={pad.l + plotW / 2} y={H - 4} textAnchor="middle" fontSize={11} fill="var(--mantine-color-dimmed)">Classe de {unit} (cm)</text>
          </svg>
          {hc && hover !== null && (
            <div className="chart-tooltip" style={{ left: `${((pad.l + (hover + 0.5) * slot) / W) * 100}%` }}>
              <Text fz="xs" fw={700}>{unit} {label(hc)} cm</Text>
              <Text fz="xs">{fmt(hc.nHa)} árvores/ha</Text>
              <Text fz="xs">{formatNumber(hc.gHa, 3)} m²/ha de área basal</Text>
              {hc.volumeHa !== null && <Text fz="xs">{formatNumber(hc.volumeHa, 2)} m³/ha</Text>}
            </div>
          )}
        </div>
      }
      table={
        <Table fz="xs" striped withTableBorder>
          <Table.Thead><Table.Tr><Table.Th>Classe (cm)</Table.Th><Table.Th ta="right">N/ha</Table.Th><Table.Th ta="right">G (m²/ha)</Table.Th><Table.Th ta="right">V (m³/ha)</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {classes.map((c) => (
              <Table.Tr key={c.from}><Table.Td>{label(c)}</Table.Td><Table.Td ta="right">{fmt(c.nHa)}</Table.Td><Table.Td ta="right">{formatNumber(c.gHa, 3)}</Table.Td><Table.Td ta="right">{formatNumber(c.volumeHa, 2)}</Table.Td></Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      }
    />
  );
}

/** Espécies de maior importância (IVI %), barras horizontais com o valor ao lado. */
export function IviChart({ rows, top = 12 }: { rows: PhytoRow[]; top?: number }) {
  const data = rows.slice(0, top);
  const max = Math.max(1, ...data.map((r) => r.ivi / 3));
  return (
    <ChartFrame
      title="Índice de valor de importância"
      hint={`As ${data.length} espécies mais importantes (IVI em %)`}
      chart={
        <div role="img" aria-label="Índice de valor de importância por espécie">
          {data.map((r) => (
            <div key={r.taxonKey} style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 38%) 1fr 48px', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <Text fz="xs" fs={isTaxon(r.taxonKey) ? 'italic' : undefined} lineClamp={1} title={r.name}>{r.name}</Text>
              <div style={{ height: 12, background: 'var(--mantine-color-default-hover)', borderRadius: 4 }}>
                <div style={{ width: `${((r.ivi / 3) / max) * 100}%`, height: '100%', background: r.dead ? '#adb5bd' : COLOR, borderRadius: 4 }} />
              </div>
              <Text fz="xs" ta="right">{formatNumber(r.ivi / 3, 1)}</Text>
            </div>
          ))}
        </div>
      }
      table={
        <Table fz="xs" striped withTableBorder>
          <Table.Thead><Table.Tr><Table.Th>Espécie</Table.Th><Table.Th ta="right">DR</Table.Th><Table.Th ta="right">FR</Table.Th><Table.Th ta="right">DoR</Table.Th><Table.Th ta="right">IVI %</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {data.map((r) => (
              <Table.Tr key={r.taxonKey}><Table.Td fs={isTaxon(r.taxonKey) ? 'italic' : undefined}>{r.name}</Table.Td><Table.Td ta="right">{formatNumber(r.dr, 1)}</Table.Td><Table.Td ta="right">{formatNumber(r.fr, 1)}</Table.Td><Table.Td ta="right">{formatNumber(r.dor, 1)}</Table.Td><Table.Td ta="right">{formatNumber(r.ivi / 3, 1)}</Table.Td></Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      }
    />
  );
}
