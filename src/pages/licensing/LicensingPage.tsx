import { Tabs } from '@mantine/core';
import { useSearchParams } from 'react-router-dom';
import type { LicenseSituation, ProcessSituation } from '../../api/types';
import { PageHeader } from '../../components/common';
import { LicensesList, ProcessesList } from '../../licensing/LicensingLists';

const PROCESS_SITUATIONS: ReadonlyArray<ProcessSituation | 'all'> = ['open', 'requirements', 'overdue', 'closed', 'all'];
const LICENSE_SITUATIONS: ReadonlyArray<LicenseSituation | 'all'> = ['valid', 'renewal', 'expired', 'inactive', 'all'];

/** Processos de licenciamento e licenças da organização. Aba, filtro e licença aberta ficam na URL. */
export function LicensingPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('aba') === 'licencas' ? 'licencas' : 'processos';
  const raw = params.get('situacao');
  const update = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) (v ? p.set(k, v) : p.delete(k));
    setParams(p, { replace: true });
  };

  return (
    <>
      <PageHeader title="Licenciamento" description="Processos nos órgãos ambientais, etapas, trâmites, prazos e licenças emitidas." />
      <Tabs value={tab} onChange={(v) => update({ aba: v === 'licencas' ? 'licencas' : null, situacao: null, licenca: null })} keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="processos">Processos</Tabs.Tab>
          <Tabs.Tab value="licencas">Licenças</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="processos">
          <ProcessesList
            showEnterprise
            situation={PROCESS_SITUATIONS.includes(raw as ProcessSituation) ? (raw as ProcessSituation) : 'open'}
            onSituationChange={(s) => update({ situacao: s === 'open' ? null : s })}
          />
        </Tabs.Panel>
        <Tabs.Panel value="licencas">
          <LicensesList
            showEnterprise
            situation={LICENSE_SITUATIONS.includes(raw as LicenseSituation) ? (raw as LicenseSituation) : 'all'}
            onSituationChange={(s) => update({ situacao: s === 'all' ? null : s })}
            openId={params.get('licenca')}
            onOpenChange={(id) => update({ licenca: id })}
          />
        </Tabs.Panel>
      </Tabs>
    </>
  );
}
