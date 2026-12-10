import { usePlantLogo } from '../../brand/BrandContext';
import {
  Alert, Badge, Box, Button, Card, Checkbox, Grid, Group, Loader, MultiSelect, Radio, SegmentedControl, Select, Stack, Switch, Text, TextInput, Title,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconEye, IconFileCheck, IconFileText } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import type { Area, Enterprise, MapElement, MapLine, Member, Paginated, PlantKind, PlantRecord, PlantSnapshotArea, PlantSnapshotElement, PlantSnapshotLine, ReliefOptions, SideLabels } from '../../api/types';
import { LineSample } from '../../components/LineSample';
import { useAuth } from '../../auth/AuthContext';
import { LoadingBlock, PageHeader } from '../../components/common';
import { notifyError, notifySuccess } from '../../components/notify';
import { epsgOf, suggestedUtm } from '../../lib/crs';
import { centroid, formatHa, formatMeters, type LngLat } from '../../lib/geodesy';
import { buildPlantPdf, type PlantSpec } from '../../plants/buildPlantPdf';
import { autoBasemap, autoLayout, fittingScale, maxExtentMeters, SHEET_SIZES, STANDARD_SCALES, type SheetSize } from '../../plants/layout';
import { archivePlantPdf } from '../../plants/archive';
import { buildReliefReport, reliefReportFileName } from '../../plants/buildReliefReport';
import { plantFileName, savePdf, specFromRecord } from '../../plants/spec';
import { creaRequiredFor } from '../../lib/shared';
import { SymbolIcon } from '../editor/ElementPanel';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const rev = (r: number) => `R${String(r).padStart(2, '0')}`;
const TITLES: Record<PlantKind, string> = { LOCATION: 'Planta de localização', DELIMITATION: 'Planta de delimitação', RELIEF: 'Planta de relevo' };

const toSnapshotArea = (a: Area, vertexTable: boolean): PlantSnapshotArea => ({
  areaId: a.id, versionId: a.currentVersion.id, version: a.currentVersion.version, validated: !!a.currentVersion.validatedAt,
  name: a.name, typeName: a.areaType.name, color: a.areaType.color, sortOrder: 0, areaM2: a.currentVersion.areaM2,
  perimeterM: a.currentVersion.perimeterM, vertexCount: a.currentVersion.vertexCount, vertexTable, geometry: a.currentVersion.geometry,
});

/** Geração de planta de localização ou de delimitação (Épico 07): opções, prévia em PDF e emissão de revisão. */
export function PlantGeneratorPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { me, can } = useAuth();

  const enterpriseQ = useQuery({ queryKey: ['enterprise', id], queryFn: () => api.get<Enterprise>(`/enterprises/${id}`) });
  const currentQ = useQuery({ queryKey: ['areas', id, 'plant-current'], queryFn: () => api.get<Area[]>(`/enterprises/${id}/areas`) });
  const validatedQ = useQuery({ queryKey: ['areas', id, 'plant-validated'], queryFn: () => api.get<Area[]>(`/enterprises/${id}/areas`, { source: 'validated' }) });
  const elementsQ = useQuery({ queryKey: ['elements', id, 'active'], queryFn: () => api.get<MapElement[]>(`/enterprises/${id}/elements`) });
  const linesQ = useQuery({ queryKey: ['lines', id, 'active'], queryFn: () => api.get<MapLine[]>(`/enterprises/${id}/lines`) });
  const teamQ = useQuery({ queryKey: ['users', 'team'], queryFn: () => api.get<Paginated<Member>>('/users', { status: 'ACTIVE', pageSize: 100 }), enabled: can('users.read') });
  const nextQ = useQuery({ queryKey: ['plants', id, 'next'], queryFn: () => api.get<Record<PlantKind, number>>(`/enterprises/${id}/plants/next-revisions`) });

  const [kind, setKind] = useState<PlantKind>(params.get('tipo') === 'localizacao' ? 'LOCATION' : params.get('tipo') === 'relevo' ? 'RELIEF' : 'DELIMITATION');
  const [relief, setRelief] = useState<ReliefOptions>({ interval: null, hypsometric: true });
  const [source, setSource] = useState<'validated' | 'current' | null>(null);
  const [areaIds, setAreaIds] = useState<Set<string>>(new Set());
  const [tableIds, setTableIds] = useState<string[]>([]);
  const [elementTypeIds, setElementTypeIds] = useState<Set<string>>(new Set());
  const [lineTypeIds, setLineTypeIds] = useState<Set<string>>(new Set());
  const [sheet, setSheet] = useState<'auto' | SheetSize>('auto');
  const [scale, setScale] = useState<'auto' | number>('auto');
  // Fundo automático pela dimensão do projeto (até 999 m: mapa; acima: satélite); o usuário pode fixar um dos dois
  const [basemapChoice, setBasemapChoice] = useState<'auto' | 'satellite' | 'streets'>('auto');
  const [sideLabels, setSideLabels] = useState<SideLabels>(kind === 'LOCATION' ? 'none' : 'all');
  const [responsible, setResponsible] = useState<string | null>(null);
  const [issueDate, setIssueDate] = useState(today());
  const [title, setTitle] = useState(TITLES[kind]);
  const [revisionNotes, setRevisionNotes] = useState('');
  const [preview, setPreview] = useState<{ url: string; key: string } | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const initialized = useRef(false);

  const currentAreas = currentQ.data ?? [];
  const validatedAreas = validatedQ.data ?? [];
  const sourceAreas = source === 'validated' ? validatedAreas : currentAreas;
  const elements = elementsQ.data ?? [];
  const elementTypes = useMemo(() => {
    const map = new Map<string, MapElement['elementType'] & { count: number }>();
    elements.forEach((e) => map.set(e.elementTypeId, { ...e.elementType, count: (map.get(e.elementTypeId)?.count ?? 0) + 1 }));
    return [...map.values()];
  }, [elements]);
  const lines = linesQ.data ?? [];
  const lineTypes = useMemo(() => {
    const map = new Map<string, MapLine['lineType'] & { count: number }>();
    lines.forEach((l) => map.set(l.lineTypeId, { ...l.lineType, count: (map.get(l.lineTypeId)?.count ?? 0) + 1 }));
    return [...map.values()];
  }, [lines]);

  // Linhas: todas na delimitação (quando carregam depois das áreas)
  const linesInitialized = useRef(false);
  useEffect(() => {
    if (linesInitialized.current || !linesQ.data) return;
    linesInitialized.current = true;
    if (kind !== 'LOCATION') setLineTypeIds(new Set(linesQ.data.map((l) => l.lineTypeId)));
  }, [linesQ.data, kind]);

  // Padrões ao carregar: versão validada se houver, todas as áreas, quadro de vértices da primeira camada, RT = responsável do empreendimento
  useEffect(() => {
    if (initialized.current || !currentQ.data || !validatedQ.data || !elementsQ.data || !enterpriseQ.data) return;
    initialized.current = true;
    const src = validatedQ.data.length ? 'validated' : 'current';
    setSource(src);
    const list = src === 'validated' ? validatedQ.data : currentQ.data;
    setAreaIds(new Set(list.map((a) => a.id)));
    setTableIds(list.length ? list.filter((a) => a.areaType.id === list[0].areaType.id).map((a) => a.id) : []);
    if (kind !== 'LOCATION') setElementTypeIds(new Set(elementsQ.data.map((e) => e.elementTypeId)));
    setResponsible(enterpriseQ.data.responsibleUserId ?? me?.user.id ?? null);
  }, [currentQ.data, validatedQ.data, elementsQ.data, enterpriseQ.data, kind, me]);

  useEffect(() => {
    if (nextQ.data) setRevisionNotes((n) => n || (nextQ.data[kind] === 0 ? 'Emissão inicial' : ''));
  }, [nextQ.data, kind]);

  const changeKind = (k: PlantKind) => {
    setKind(k);
    setTitle(TITLES[k]);
    setBasemapChoice('auto');
    setSideLabels(k === 'LOCATION' ? 'none' : 'all');
    setElementTypeIds(k === 'LOCATION' ? new Set() : new Set(elements.map((e) => e.elementTypeId)));
    setLineTypeIds(k === 'LOCATION' ? new Set() : new Set(lines.map((l) => l.lineTypeId)));
    setSheet('auto');
    setScale('auto');
    setRevisionNotes('');
  };

  const changeSource = (s: 'validated' | 'current') => {
    setSource(s);
    const ids = new Set((s === 'validated' ? validatedAreas : currentAreas).map((a) => a.id));
    setAreaIds((prev) => new Set([...prev].filter((x) => ids.has(x))));
    setTableIds((prev) => prev.filter((x) => ids.has(x)));
  };

  // ── Especificação (prévia) ──
  const enterprise = enterpriseQ.data;
  const team = (teamQ.data?.items ?? []).filter((m) => m.role !== 'CLIENT');
  const responsibleMember = team.find((m) => m.id === responsible);
  const responsibleName = responsibleMember?.name ?? (responsible === me?.user.id ? me?.user.name : undefined);
  const responsibleCrea = responsibleMember ? responsibleMember.crea : responsible === me?.user.id ? me?.user.crea ?? null : null;
  /** Engenheiro sem CREA cadastrado não emite (a API recusa); outros perfis emitem sem o registro. */
  const missingCrea = !!responsibleMember && !responsibleMember.crea && creaRequiredFor(responsibleMember.role);
  const chosenAreas = sourceAreas.filter((a) => areaIds.has(a.id));
  const chosenElements = elements.filter((e) => elementTypeIds.has(e.elementTypeId));
  const chosenLines = lines.filter((l) => lineTypeIds.has(l.lineTypeId));
  const enterprisePoint: LngLat | null = enterprise?.longitude != null && enterprise.latitude != null ? [enterprise.longitude, enterprise.latitude] : null;

  const layout = useMemo(() => {
    const pts: LngLat[] = chosenAreas.flatMap((a) => a.currentVersion.geometry.coordinates[0] as LngLat[]);
    if (kind === 'LOCATION' && enterprisePoint) pts.push(enterprisePoint);
    if (kind !== 'LOCATION') chosenElements.forEach((e) => pts.push([e.longitude, e.latitude]));
    if (kind !== 'LOCATION') chosenLines.forEach((l) => l.coordinates.forEach((c) => pts.push(c)));
    const auto = autoLayout(kind === 'LOCATION' ? 'LOCATION' : 'DELIMITATION', pts);
    if (!auto) return null;
    const sheetSize = sheet === 'auto' ? auto.sheet : sheet;
    const scaleDenominator = scale !== 'auto' ? scale : sheet === 'auto' ? auto.scaleDenominator : fittingScale(sheetSize, auto.widthM, auto.heightM);
    const center = kind === 'LOCATION' && enterprisePoint ? enterprisePoint : auto.center;
    const utm = suggestedUtm(centroid(pts));
    return { sheetSize, scaleDenominator, center, zone: utm.zone!, hemisphere: utm.hemisphere!, epsg: epsgOf(utm), auto, extentM: maxExtentMeters(pts), autoBasemap: autoBasemap(pts) };
  }, [chosenAreas, chosenElements, chosenLines, kind, sheet, scale, enterprisePoint]); // eslint-disable-line react-hooks/exhaustive-deps

  const basemap = basemapChoice === 'auto' ? layout?.autoBasemap ?? 'streets' : basemapChoice;
  const revision = nextQ.data?.[kind] ?? 0;
  const ready = !!enterprise && !!layout && !!responsibleName && !missingCrea && (kind === 'LOCATION' ? !!enterprisePoint || chosenAreas.length > 0 : chosenAreas.length > 0);

  const plantLogo = usePlantLogo();
  const buildSpec = (draft: boolean): PlantSpec => ({
    kind, title: title.trim() || TITLES[kind], revision, revisionNotes: revisionNotes.trim() || null, issueDate,
    responsibleName: responsibleName ?? '', responsibleCrea, sheetSize: layout!.sheetSize, scaleDenominator: layout!.scaleDenominator,
    zone: layout!.zone, hemisphere: layout!.hemisphere, epsg: layout!.epsg, basemap, sideLabels, center: layout!.center,
    organizationName: me?.organization.name ?? '', logo: plantLogo,
    enterprise: {
      name: enterprise!.name, code: enterprise!.code, street: enterprise!.street ?? null, number: enterprise!.number ?? null, district: enterprise!.district ?? null,
      city: enterprise!.city ?? null, state: enterprise!.state ?? null, carNumber: enterprise!.carNumber, propertyRegistration: enterprise!.propertyRegistration,
      latitude: enterprise!.latitude, longitude: enterprise!.longitude,
    },
    client: { name: enterprise!.client.name, tradeName: enterprise!.client.tradeName, document: enterprise!.client.document },
    versionSource: source ?? 'current',
    areas: chosenAreas.map((a, i) => ({ ...toSnapshotArea(a, kind === 'DELIMITATION' && tableIds.includes(a.id)), sortOrder: i })),
    elements: chosenElements.map((e): PlantSnapshotElement => ({
      id: e.id, name: e.name, specification: e.specification, latitude: e.latitude, longitude: e.longitude, typeId: e.elementTypeId,
      typeName: e.elementType.name, shape: e.elementType.shape, code: e.elementType.code, color: e.elementType.color, sortOrder: 0,
    })),
    lines: chosenLines.map((l): PlantSnapshotLine => ({
      id: l.id, name: l.name, coordinates: l.coordinates, lengthM: l.lengthM, typeId: l.lineTypeId, typeName: l.lineType.name,
      color: l.lineType.color, style: l.lineType.style, width: l.lineType.width, sortOrder: l.lineType.sortOrder,
    })),
    relief: kind === 'RELIEF' ? relief : undefined,
    draft,
  });

  const specKey = ready ? JSON.stringify({ ...buildSpec(true), revisionNotes: null }) : '';
  const stale = !!preview && preview.key !== specKey;

  const generatePreview = async (doc: 'plant' | 'report' = 'plant') => {
    setProgress('Preparando…');
    try {
      const bytes = doc === 'report' ? await buildReliefReport(buildSpec(true), setProgress) : await buildPlantPdf(buildSpec(true), setProgress);
      if (preview) URL.revokeObjectURL(preview.url);
      setPreview({ url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' })), key: specKey });
    } catch (e) {
      notifyError(e, (e as Error).message);
    }
    setProgress(null);
  };
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  const issue = useMutation({
    mutationFn: async () => {
      const record = await api.post<PlantRecord>(`/enterprises/${id}/plants`, {
        kind, title: title.trim() || undefined, revisionNotes: revisionNotes.trim() || undefined, issueDate, responsibleUserId: responsible,
        sheetSize: layout!.sheetSize, scaleDenominator: layout!.scaleDenominator, crsEpsg: layout!.epsg, versionSource: source,
        areaIds: chosenAreas.map((a) => a.id), vertexTableAreaIds: kind === 'DELIMITATION' ? tableIds.filter((t) => areaIds.has(t)) : [],
        elementIds: chosenElements.map((e) => e.id),
        lineIds: chosenLines.map((l) => l.id),
        layout: { basemap, sideLabels, center: layout!.center, zone: layout!.zone, hemisphere: layout!.hemisphere, ...(kind === 'RELIEF' ? { relief } : {}) },
      });
      setProgress('Gerando o PDF da revisão emitida…');
      const spec = specFromRecord(record, plantLogo);
      const bytes = await buildPlantPdf(spec, setProgress);
      savePdf(bytes, plantFileName(spec));
      setProgress('Arquivando o PDF…');
      let archived = true;
      try {
        await archivePlantPdf(record.id, bytes);
      } catch {
        archived = false;
      }
      // Planta de relevo: o relatório técnico sai junto, gerado do mesmo registro
      let report = true;
      if (record.kind === 'RELIEF') {
        try {
          setProgress('Gerando o relatório técnico de relevo…');
          savePdf(await buildReliefReport(spec, setProgress), reliefReportFileName(spec));
        } catch {
          report = false;
        }
      }
      return { record, archived, report };
    },
    onSuccess: ({ record: r, archived, report }) => {
      setProgress(null);
      queryClient.invalidateQueries({ queryKey: ['plants', id] });
      queryClient.invalidateQueries({ queryKey: ['enterprise', id] });
      queryClient.invalidateQueries({ queryKey: ['audit'] });
      notifySuccess(`${r.title} ${rev(r.revision)} emitida`);
      if (!archived) notifyError(null, 'A planta foi emitida, mas o PDF não foi arquivado. Use "Baixar PDF" na lista para arquivá-lo.');
      if (!report) notifyError(null, 'A planta foi emitida, mas o relatório de relevo não foi gerado. Use "Relatório" na lista de plantas.');
      navigate(`/empreendimentos/${id}?aba=plantas`);
    },
    onError: (e) => { setProgress(null); notifyError(e, (e as Error).message); },
  });

  const confirmIssue = () =>
    modals.openConfirmModal({
      title: `Emitir ${title} ${rev(revision)}`,
      children: (
        <Text fz="sm">
          A revisão <b>{rev(revision)}</b> será registrada com responsável técnico <b>{responsibleName}</b> e data {issueDate.split('-').reverse().join('/')}.
          Depois de emitida ela não pode ser alterada; ajustes geram uma nova revisão.
          {kind === 'RELIEF' && ' Junto com a planta é baixado o relatório técnico de caracterização do relevo.'}
        </Text>
      ),
      labels: { confirm: kind === 'RELIEF' ? 'Emitir e baixar PDFs' : 'Emitir e baixar PDF', cancel: 'Cancelar' },
      onConfirm: () => issue.mutate(),
    });

  if (enterpriseQ.isLoading || currentQ.isLoading || validatedQ.isLoading || elementsQ.isLoading || linesQ.isLoading || !source) return <LoadingBlock />;
  if (!enterprise) return null;

  const teamOptions = team.length ? team.map((m) => ({ value: m.id, label: m.crea ? `${m.name} · ${m.crea}` : m.name })) : me ? [{ value: me.user.id, label: me.user.name }] : [];
  const unvalidatedCount = currentAreas.length - validatedAreas.length;

  return (
    <>
      <PageHeader
        title={`Nova ${TITLES[kind].toLowerCase()}`}
        breadcrumbs={[{ label: 'Empreendimentos', to: '/empreendimentos' }, { label: enterprise.name, to: `/empreendimentos/${id}?aba=plantas` }, { label: 'Nova planta' }]}
      />
      <Grid>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack>
            <Card withBorder padding="md">
              <Stack gap="sm">
                <SegmentedControl fullWidth value={kind} onChange={(v) => changeKind(v as PlantKind)} data={[{ value: 'DELIMITATION', label: 'Delimitação' }, { value: 'LOCATION', label: 'Localização' }, { value: 'RELIEF', label: 'Relevo' }]} />
                <TextInput label="Título" value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
              </Stack>
            </Card>

            <Card withBorder padding="md">
              <Title order={6} mb="xs">Áreas</Title>
              <Radio.Group value={source} onChange={(v) => changeSource(v as 'validated' | 'current')}>
                <Stack gap={4} mb="sm">
                  <Radio value="validated" label={`Última versão validada (${validatedAreas.length} área(s))`} disabled={!validatedAreas.length} />
                  <Radio value="current" label="Versão atual (inclui não validadas)" />
                </Stack>
              </Radio.Group>
              {source === 'validated' && unvalidatedCount > 0 && (
                <Alert variant="light" color="yellow" p="xs" mb="sm" fz="xs">{unvalidatedCount} área(s) sem versão validada ficam de fora. Valide-as no editor ou use a versão atual.</Alert>
              )}
              {source === 'current' && sourceAreas.some((a) => !a.currentVersion.validatedAt) && (
                <Alert variant="light" color="yellow" p="xs" mb="sm" fz="xs">Áreas não validadas serão marcadas com * na planta.</Alert>
              )}
              <Stack gap={4}>
                {sourceAreas.length === 0 && <Text fz="sm" c="dimmed">Nenhuma área disponível.</Text>}
                {sourceAreas.map((a) => (
                  <Checkbox
                    key={a.id}
                    checked={areaIds.has(a.id)}
                    onChange={(e) => { const checked = e.currentTarget.checked; setAreaIds((s) => { const n = new Set(s); if (checked) n.add(a.id); else n.delete(a.id); return n; }); }}
                    label={
                      <Group gap={6} wrap="nowrap">
                        <span className="area-swatch" style={{ background: a.areaType.color }} />
                        <Text fz="sm" lineClamp={1}>{a.name}</Text>
                        <Badge size="xs" variant="light" color={a.currentVersion.validatedAt ? 'forest' : 'gray'}>V{a.currentVersion.version}</Badge>
                        <Text fz="xs" c="dimmed">{formatHa(a.currentVersion.areaM2)}</Text>
                      </Group>
                    }
                  />
                ))}
              </Stack>
              {kind === 'DELIMITATION' && (
                <MultiSelect
                  mt="sm"
                  label="Quadro de vértices"
                  description="Áreas com vértices numerados e tabela de coordenadas"
                  data={chosenAreas.map((a) => ({ value: a.id, label: a.name }))}
                  value={tableIds.filter((t) => areaIds.has(t))}
                  onChange={setTableIds}
                  clearable
                />
              )}
            </Card>

            <Card withBorder padding="md">
              <Title order={6} mb="xs">Elementos pontuais</Title>
              {!elementTypes.length && <Text fz="sm" c="dimmed">Nenhum elemento cadastrado no editor.</Text>}
              <Stack gap={4}>
                {elementTypes.map((t) => (
                  <Checkbox
                    key={t.id}
                    checked={elementTypeIds.has(t.id)}
                    onChange={(e) => { const checked = e.currentTarget.checked; setElementTypeIds((s) => { const n = new Set(s); if (checked) n.add(t.id); else n.delete(t.id); return n; }); }}
                    label={<Group gap={6} wrap="nowrap"><SymbolIcon type={t} size={16} /><Text fz="sm">{t.name}</Text><Text fz="xs" c="dimmed">({t.count})</Text></Group>}
                  />
                ))}
              </Stack>
              {lineTypes.length > 0 && (
                <>
                  <Title order={6} mt="md" mb="xs">Linhas</Title>
                  <Stack gap={4}>
                    {lineTypes.map((t) => (
                      <Checkbox
                        key={t.id}
                        checked={lineTypeIds.has(t.id)}
                        onChange={(e) => { const checked = e.currentTarget.checked; setLineTypeIds((s) => { const n = new Set(s); if (checked) n.add(t.id); else n.delete(t.id); return n; }); }}
                        label={<Group gap={6} wrap="nowrap"><LineSample type={t} length={22} /><Text fz="sm">{t.name}</Text><Text fz="xs" c="dimmed">({t.count})</Text></Group>}
                      />
                    ))}
                  </Stack>
                </>
              )}
            </Card>

            <Card withBorder padding="md">
              <Title order={6} mb="xs">Folha e mapa</Title>
              <Group grow>
                <Select label="Folha" value={sheet} allowDeselect={false} onChange={(v) => { setSheet((v ?? 'auto') as 'auto' | SheetSize); setScale('auto'); }}
                  data={[{ value: 'auto', label: `Automática${layout ? ` (${layout.auto.sheet})` : ''}` }, ...SHEET_SIZES.map((s) => ({ value: s, label: s }))]} />
                <Select label="Escala" value={String(scale)} allowDeselect={false} onChange={(v) => setScale(!v || v === 'auto' ? 'auto' : Number(v))}
                  data={[{ value: 'auto', label: `Automática${layout ? ` (1:${layout.scaleDenominator.toLocaleString('pt-BR')})` : ''}` }, ...STANDARD_SCALES.map((s) => ({ value: String(s), label: `1:${s.toLocaleString('pt-BR')}` }))]} />
              </Group>
              {kind === 'RELIEF' ? (
                <Stack gap="xs" mt="sm">
                  <Select label="Curvas de nível — equidistância" value={relief.interval === null ? 'auto' : String(relief.interval)} allowDeselect={false}
                    onChange={(v) => setRelief((r) => ({ ...r, interval: !v || v === 'auto' ? null : Number(v) }))}
                    data={[{ value: 'auto', label: 'Automática (pelo desnível)' }, ...[5, 10, 20, 25, 50, 100].map((m) => ({ value: String(m), label: `${m} m` }))]} />
                  <Switch label="Cores por altitude (hipsometria)" checked={relief.hypsometric} onChange={(e) => { const on = e.currentTarget.checked; setRelief((r) => ({ ...r, hypsometric: on })); }} />
                  <Text fz="xs" c="dimmed">Sombreamento e curvas a partir do SRTM (~30 m): bom para leitura do terreno, declividade geral e drenagem. Não substitui levantamento planialtimétrico com GNSS/estação total.</Text>
                </Stack>
              ) : (
              <Select mt="sm" label="Fundo da planta" value={basemapChoice} allowDeselect={false} onChange={(v) => setBasemapChoice((v ?? 'auto') as 'auto' | 'satellite' | 'streets')}
                description={layout ? `Maior dimensão do projeto: ${formatMeters(layout.extentM)} — automático usa mapa até 999 m e satélite acima` : 'Automático: mapa até 999 m de extensão, satélite acima'}
                data={[
                  { value: 'auto', label: `Automático (${basemap === 'satellite' ? 'satélite' : 'mapa'})` },
                  { value: 'streets', label: 'Mapa' },
                  { value: 'satellite', label: 'Satélite' },
                ]} />
              )}
              <Select mt="sm" label="Cotas (medida de cada lado)" value={sideLabels} allowDeselect={false} onChange={(v) => setSideLabels((v ?? 'all') as SideLabels)}
                description="Comprimento em metros ao longo de cada lado, do lado de fora da área"
                data={[
                  { value: 'all', label: 'Todas as áreas' },
                  { value: 'table', label: 'Só áreas com quadro de vértices' },
                  { value: 'none', label: 'Sem cotas' },
                ]} />
              {layout && <Text fz="xs" c="dimmed" mt="xs">SIRGAS 2000 / UTM {layout.zone}{layout.hemisphere} (EPSG:{layout.epsg}) · folha e escala automáticas pela dimensão do projeto</Text>}
            </Card>

            <Card withBorder padding="md">
              <Title order={6} mb="xs">Carimbo</Title>
              <Stack gap="xs">
                <Select
                  label="Responsável técnico" withAsterisk data={teamOptions} value={responsible} onChange={setResponsible} searchable
                  description={responsibleCrea ? `Sai no carimbo: ${responsibleCrea}` : undefined}
                  error={missingCrea ? 'CREA não cadastrado: cadastre em Equipe e usuários (ou em Meu perfil) para emitir' : undefined}
                />
                {!missingCrea && responsibleName && !responsibleCrea && <Text fz="xs" c="orange">Sem CREA cadastrado: a planta sai só com o nome do responsável.</Text>}
                <Group grow>
                  <TextInput label="Data" type="date" withAsterisk value={issueDate} onChange={(e) => setIssueDate(e.currentTarget.value)} />
                  <TextInput label="Revisão" value={rev(revision)} readOnly variant="filled" description="Sequencial automática" />
                </Group>
                <TextInput label="Descrição da revisão" placeholder="Ex.: Emissão inicial / Ajuste da APP" value={revisionNotes} onChange={(e) => setRevisionNotes(e.currentTarget.value)} />
              </Stack>
            </Card>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Card withBorder padding="md" h="100%">
            <Group justify="space-between" mb="sm">
              <div>
                <Title order={5}>Prévia</Title>
                <Text fz="xs" c="dimmed">{layout ? `${layout.sheetSize} paisagem · 1:${layout.scaleDenominator.toLocaleString('pt-BR')} · ${rev(revision)}` : 'Selecione ao menos uma área'}</Text>
              </div>
              <Group gap="xs">
                <Button variant="light" leftSection={<IconEye size={16} />} onClick={() => generatePreview()} disabled={!ready || !!progress} loading={!!progress && !issue.isPending}>
                  {preview ? 'Atualizar prévia' : 'Gerar prévia'}
                </Button>
                {kind === 'RELIEF' && (
                  <Button variant="light" leftSection={<IconFileText size={16} />} onClick={() => generatePreview('report')} disabled={!ready || !!progress || !chosenAreas.length}>
                    Prévia do relatório
                  </Button>
                )}
                {can('plants.issue') && (
                  <Button leftSection={<IconFileCheck size={16} />} onClick={confirmIssue} disabled={!ready || !!progress || !issueDate} loading={issue.isPending}>
                    Emitir {rev(revision)}
                  </Button>
                )}
              </Group>
            </Group>
            {!ready && <Alert variant="light" color="yellow" mb="sm">{kind !== 'LOCATION' ? 'Selecione ao menos uma área' : 'Informe a localização do empreendimento ou selecione uma área'} e o responsável técnico.</Alert>}
            {stale && <Alert variant="light" color="slateBlue" mb="sm" p="xs">As opções mudaram. Atualize a prévia para conferir.</Alert>}
            {progress && <Group gap="xs" mb="sm"><Loader size="xs" /><Text fz="sm">{progress}</Text></Group>}
            <Box style={{ height: '78vh', border: '1px solid var(--mantine-color-default-border)', borderRadius: 8, overflow: 'hidden', background: 'var(--mantine-color-gray-1)' }}>
              {preview ? (
                <iframe title="Prévia da planta" src={preview.url} style={{ width: '100%', height: '100%', border: 0 }} data-testid="plant-preview" />
              ) : (
                <Stack h="100%" align="center" justify="center" gap={4}>
                  <Text c="dimmed" fz="sm">Clique em “Gerar prévia” para revisar a planta antes de emitir.</Text>
                  <Text c="dimmed" fz="xs">A prévia leva alguns segundos (carrega a imagem de fundo na resolução de impressão).</Text>
                </Stack>
              )}
            </Box>
          </Card>
        </Grid.Col>
      </Grid>
    </>
  );
}
