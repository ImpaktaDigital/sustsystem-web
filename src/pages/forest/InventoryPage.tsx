import { Alert, Anchor, Badge, Tabs, Text } from '@mantine/core';
import { IconArchive, IconDeviceMobile } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import type { ForestInventoryDetail, InventoryResultsResponse } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { LoadingBlock, PageHeader } from '../../components/common';
import { PlotsPanel } from '../../forest/PlotsPanel';
import { ReportView } from '../../forest/ReportView';
import { ChartsPanel, SpeciesPanel, StatsPanel, SummaryPanel } from '../../forest/ResultsPanels';
import { SettingsPanel } from '../../forest/SettingsPanel';
import { FOREST_PURPOSE_LABELS, INVENTORY_STATUS_LABELS } from '../../lib/shared';
import { STATUS_COLORS } from './InventoriesPage';

const TABS = [
  { value: 'resumo', label: 'Resumo' },
  { value: 'parcelas', label: 'Parcelas e árvores' },
  { value: 'especies', label: 'Espécies' },
  { value: 'estatistica', label: 'Estatística' },
  { value: 'graficos', label: 'Gráficos' },
  { value: 'relatorio', label: 'Relatório' },
  { value: 'config', label: 'Configurações', write: true },
];

export function InventoryPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const write = can('forest.write');
  const tabs = TABS.filter((t) => !t.write || write);
  const tab = tabs.find((t) => t.value === params.get('aba'))?.value ?? 'resumo';
  const invQ = useQuery({ queryKey: ['forest', 'inventory', id], queryFn: () => api.get<ForestInventoryDetail>(`/forest/inventories/${id}`) });
  const resultsQ = useQuery({
    queryKey: ['forest', 'results', id],
    queryFn: () => api.get<InventoryResultsResponse>(`/forest/inventories/${id}/results`),
    enabled: !!invQ.data && tab !== 'parcelas' && tab !== 'config',
  });
  const inv = invQ.data;
  if (invQ.isLoading) return <LoadingBlock />;
  if (!inv) return <Alert color="red">Inventário não encontrado ou sem acesso.</Alert>;
  const r = resultsQ.data;
  const empty = !inv.plots.length;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Inventário florestal', to: '/inventarios' }, { label: inv.title }]}
        title={inv.title}
        description={
          <>
            <Anchor component={Link} to={`/empreendimentos/${inv.enterprise.id}`} fz="sm">{inv.enterprise.name}</Anchor>
            {' · '}{FOREST_PURPOSE_LABELS[inv.purpose]}{inv.responsible ? ` · ${inv.responsible.name}` : ''}
          </>
        }
        actions={<Badge size="lg" variant="light" color={inv.archivedAt ? 'gray' : STATUS_COLORS[inv.status]}>{inv.archivedAt ? 'Arquivado' : INVENTORY_STATUS_LABELS[inv.status]}</Badge>}
      />
      {inv.archivedAt && <Alert color="gray" icon={<IconArchive size={18} />} mb="md">Inventário arquivado: somente leitura. Restaure em Configurações para editar.</Alert>}
      <Tabs value={tab} onChange={(v) => { const p = new URLSearchParams(params); if (v && v !== 'resumo') p.set('aba', v); else p.delete('aba'); setParams(p, { replace: true }); }} keepMounted={false} className="no-print-tabs">
        <Tabs.List mb="md" className="no-print">
          {tabs.map((t) => <Tabs.Tab key={t.value} value={t.value}>{t.label}</Tabs.Tab>)}
        </Tabs.List>
        <Tabs.Panel value="parcelas"><PlotsPanel inv={inv} canCollect={can('forest.collect')} /></Tabs.Panel>
        {write && <Tabs.Panel value="config"><SettingsPanel inv={inv} /></Tabs.Panel>}
        {['resumo', 'especies', 'estatistica', 'graficos', 'relatorio'].map((v) => (
          <Tabs.Panel key={v} value={v}>
            {empty && v === 'resumo' ? (
              <Alert color="blue" icon={<IconDeviceMobile size={18} />} title="Comece pelas parcelas">
                <Text fz="sm">
                  No app SustSystem Campo, abra <b>Inventário</b>, escolha este inventário e lance as parcelas com o GPS e as árvores — funciona sem internet e sincroniza depois.
                  Também dá para lançar ou importar uma planilha em <Anchor fz="sm" onClick={() => setParams({ aba: 'parcelas' })}>Parcelas e árvores</Anchor>.
                </Text>
              </Alert>
            ) : !r ? <LoadingBlock /> : (
              <>
                {v === 'resumo' && <SummaryPanel r={r} />}
                {v === 'especies' && <SpeciesPanel r={r} canWrite={write} />}
                {v === 'estatistica' && <StatsPanel r={r} />}
                {v === 'graficos' && <ChartsPanel r={r} />}
                {v === 'relatorio' && <ReportView inv={inv} r={r} />}
              </>
            )}
          </Tabs.Panel>
        ))}
      </Tabs>
    </>
  );
}
