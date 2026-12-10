import { Group, SegmentedControl, Table, Text } from '@mantine/core';
import { useState } from 'react';
import type { CashflowMonth } from '../api/types';
import { formatMoney } from '../lib/shared';

/** Paleta validada (scripts/validate_palette.js da skill dataviz): entradas azul, saídas laranja. */
const IN = '#257de0';
const OUT = '#f47230';
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const label = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const compact = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : v.toLocaleString('pt-BR', { maximumFractionDigits: 0 }));

/**
 * Fluxo de caixa mensal: duas barras por mês (entradas e saídas). Parte cheia = realizado; parte clara com contorno
 * tracejado = previsto (inclui vencidos não pagos no mês atual). Um só eixo (R$). Passe o mouse para os valores;
 * "Tabela" mostra os números (a cor laranja fica abaixo de 3:1 no fundo branco, então a tabela é o apoio).
 */
export function CashflowChart({ months, current }: { months: CashflowMonth[]; current: string }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [hover, setHover] = useState<number | null>(null);
  const W = 760;
  const H = 260;
  const pad = { l: 56, r: 12, t: 12, b: 28 };
  const inTotal = (m: CashflowMonth) => m.received + m.receivableForecast + m.receivableLate;
  const outTotal = (m: CashflowMonth) => m.paid + m.payableForecast + m.payableLate;
  const max = Math.max(1, ...months.flatMap((m) => [inTotal(m), outTotal(m)]));
  const step = 10 ** Math.floor(Math.log10(max));
  const top = Math.ceil(max / step) * step;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * top);
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const slot = plotW / months.length;
  const barW = Math.min(22, slot * 0.32);
  const y = (v: number) => pad.t + plotH - (v / top) * plotH;
  const h = (v: number) => (v / top) * plotH;

  /** Barra empilhada realizado (cheio) + previsto (claro, tracejado), cantos arredondados só no topo. */
  const bar = (x: number, realized: number, forecast: number, color: string, key: string) => {
    const total = realized + forecast;
    if (total <= 0) return null;
    const r = Math.min(4, barW / 2);
    const topY = y(total);
    const base = y(0);
    const path = `M${x},${base} V${topY + r} Q${x},${topY} ${x + r},${topY} H${x + barW - r} Q${x + barW},${topY} ${x + barW},${topY + r} V${base} Z`;
    const clip = `clip-${key}`;
    return (
      <g key={key}>
        <clipPath id={clip}><path d={path} /></clipPath>
        <g clipPath={`url(#${clip})`}>
          {forecast > 0 && <rect x={x} y={topY} width={barW} height={h(forecast)} fill={color} fillOpacity={0.28} />}
          {realized > 0 && <rect x={x} y={y(realized)} width={barW} height={h(realized)} fill={color} />}
          {realized > 0 && forecast > 0 && <rect x={x} y={y(realized) - 1} width={barW} height={2} fill="var(--mantine-color-body)" />}
        </g>
        {forecast > 0 && <path d={path} fill="none" stroke={color} strokeWidth={1.2} strokeDasharray={realized > 0 ? undefined : '3 2'} />}
      </g>
    );
  };

  const hm = hover !== null ? months[hover] : null;
  return (
    <div>
      <Group justify="space-between" mb="xs" wrap="wrap">
        <Group gap="md">
          <Legend color={IN} label="Entradas (a receber)" />
          <Legend color={OUT} label="Saídas (a pagar)" />
          <Group gap={6}><svg width={14} height={12}><rect x={1} y={1} width={12} height={10} rx={2} fill="#888" fillOpacity={0.28} stroke="#888" strokeDasharray="3 2" /></svg><Text fz="xs" c="dimmed">claro = previsto</Text></Group>
        </Group>
        <SegmentedControl size="xs" value={view} onChange={(v) => setView(v as 'chart' | 'table')} data={[{ value: 'chart', label: 'Gráfico' }, { value: 'table', label: 'Tabela' }]} />
      </Group>
      {view === 'table' ? (
        <Table.ScrollContainer minWidth={640}>
          <Table striped fz="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Mês</Table.Th><Table.Th ta="right">Recebido</Table.Th><Table.Th ta="right">A receber</Table.Th>
                <Table.Th ta="right">Pago</Table.Th><Table.Th ta="right">A pagar</Table.Th><Table.Th ta="right">Saldo do mês</Table.Th><Table.Th ta="right">Acumulado</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {months.map((m) => (
                <Table.Tr key={m.month} fw={m.month === current ? 700 : undefined}>
                  <Table.Td>{label(m.month)}</Table.Td>
                  <Table.Td ta="right">{formatMoney(m.received)}</Table.Td>
                  <Table.Td ta="right">{formatMoney(m.receivableForecast + m.receivableLate)}</Table.Td>
                  <Table.Td ta="right">{formatMoney(m.paid)}</Table.Td>
                  <Table.Td ta="right">{formatMoney(m.payableForecast + m.payableLate)}</Table.Td>
                  <Table.Td ta="right" c={m.net < 0 ? 'red' : undefined}>{formatMoney(m.net)}</Table.Td>
                  <Table.Td ta="right" c={m.cumulative < 0 ? 'red' : undefined}>{formatMoney(m.cumulative)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      ) : (
        <div style={{ position: 'relative' }}>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Fluxo de caixa mensal: entradas e saídas, realizadas e previstas" onMouseLeave={() => setHover(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--mantine-color-default-border)" />
                <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--mantine-color-dimmed)">{compact(t)}</text>
              </g>
            ))}
            {months.map((m, i) => {
              const cx = pad.l + slot * i + slot / 2;
              return (
                <g key={m.month}>
                  {hover === i && <rect x={pad.l + slot * i + 2} y={pad.t} width={slot - 4} height={plotH} fill="var(--mantine-color-default-hover)" />}
                  {bar(cx - barW - 1, m.received, m.receivableForecast + m.receivableLate, IN, `in-${m.month}`)}
                  {bar(cx + 1, m.paid, m.payableForecast + m.payableLate, OUT, `out-${m.month}`)}
                  <text x={cx} y={H - 8} textAnchor="middle" fontSize={11} fill={m.month === current ? 'var(--mantine-color-text)' : 'var(--mantine-color-dimmed)'} fontWeight={m.month === current ? 700 : 400}>{label(m.month)}</text>
                  <rect x={pad.l + slot * i} y={pad.t} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} />
                </g>
              );
            })}
            <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--mantine-color-gray-5)" />
          </svg>
          {hm && (
            <div className="chart-tooltip" style={{ left: `${((pad.l + slot * hover! + slot / 2) / W) * 100}%` }}>
              <Text fz="xs" fw={700} mb={2}>{label(hm.month)}</Text>
              <TipRow color={IN} label="Recebido" value={hm.received} />
              <TipRow color={IN} light label="A receber" value={hm.receivableForecast + hm.receivableLate} />
              {hm.receivableLate > 0 && <Text fz={11} c="dimmed">inclui {formatMoney(hm.receivableLate)} em atraso</Text>}
              <TipRow color={OUT} label="Pago" value={hm.paid} />
              <TipRow color={OUT} light label="A pagar" value={hm.payableForecast + hm.payableLate} />
              {hm.payableLate > 0 && <Text fz={11} c="dimmed">inclui {formatMoney(hm.payableLate)} em atraso</Text>}
              <Text fz="xs" fw={700} mt={4}>Saldo: {formatMoney(hm.net)} · acumulado {formatMoney(hm.cumulative)}</Text>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Legend({ color, label: text }: { color: string; label: string }) {
  return <Group gap={6}><span style={{ width: 12, height: 12, borderRadius: 3, background: color, display: 'inline-block' }} /><Text fz="xs">{text}</Text></Group>;
}

function TipRow({ color, light, label: text, value }: { color: string; light?: boolean; label: string; value: number }) {
  return (
    <Group gap={6} wrap="nowrap" justify="space-between">
      <Group gap={6} wrap="nowrap"><span style={{ width: 9, height: 9, borderRadius: 2, background: color, opacity: light ? 0.35 : 1, display: 'inline-block' }} /><Text fz="xs">{text}</Text></Group>
      <Text fz="xs" fw={600}>{formatMoney(value)}</Text>
    </Group>
  );
}
