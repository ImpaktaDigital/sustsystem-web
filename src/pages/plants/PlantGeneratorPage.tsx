import { usePlantLogo } from '../../brand/BrandContext';
import {
  ActionIcon, Alert, Autocomplete, Badge, Box, Button, Card, Checkbox, Grid, Group, Loader, MultiSelect, Progress, Radio, SegmentedControl, Select, Stack, Switch, Text,
  TextInput, Title, Tooltip,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import { IconCurrentLocation, IconEye, IconFileCheck, IconFileText, IconFocusCentered, IconMapPin, IconMinus, IconPlus, IconRoute, IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import type { Area, Enterprise, MapElement, MapLine, Member, Paginated, PlantKind, PlantRecord, PlantSnapshotArea, PlantSnapshotElement, PlantSnapshotLine, ReliefOptions, RouteData, SideLabels } from '../../api/types';
import { LineSample } from '../../components/LineSample';
import { useAuth } from '../../auth/AuthContext';
import { LoadingBlock, PageHeader } from '../../components/common';
import { notifyError, notifySuccess } from '../../components/notify';
import { epsgOf, suggestedUtm } from '../../lib/crs';
import { reverseGeocode } from '../../lib/geocode';
import { centroid, formatHa, formatMeters, type LngLat } from '../../lib/geodesy';
import { computeRoute, formatDistance, formatDuration, lastMileM, mainRoads, googleIssue, resolvePlace, searchPlaces, type PlaceOption } from '../../lib/routing';
import { buildPlantPdf, type PlantSpec } from '../../plants/buildPlantPdf';
import { autoBasemap, autoLayout, fittingScale, frameCorners, frameFit, maxExtentMeters, ROUTE_PADDING, SHEET_SIZES, STANDARD_SCALES, stepScale, type SheetSize } from '../../plants/layout';
import { archivePlantPdf } from '../../plants/archive';
import { buildPlantReport, REPORT_LABELS } from '../../plants/reports';
import { plantFileName, savePdf, specFromRecord } from '../../plants/spec';
import { creaRequiredFor } from '../../lib/shared';
import { SymbolIcon } from '../editor/ElementPanel';
import { PlantFrameMap, ROUTE_COLOR, type FrameMapPoint } from './PlantFrameMap';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const rev = (r: number) => `R${String(r).padStart(2, '0')}`;
const TITLES: Record<PlantKind, string> = { LOCATION: 'Planta de localização', DELIMITATION: 'Planta de delimitação', RELIEF: 'Planta de relevo', ROUTE: 'Planta de percurso' };
/** Tipos oferecidos no gerador (a planta de localização foi substituída pela de percurso). */
type GenKind = 'DELIMITATION' | 'ROUTE' | 'RELIEF';
const KIND_PARAM: Record<string, GenKind> = { delimitacao: 'DELIMITATION', percurso: 'ROUTE', localizacao: 'ROUTE', relevo: 'RELIEF' };
const scaleLabel = (s: number) => `1:${s.toLocaleString('pt-BR')}`;

const toSnapshotArea = (a: Area, vertexTable: boolean): PlantSnapshotArea => ({
  areaId: a.id, versionId: a.currentVersion.id, version: a.currentVersion.version, validated: !!a.currentVersion.validatedAt,
  name: a.name, typeName: a.areaType.name, color: a.areaType.color, sortOrder: 0, areaM2: a.currentVersion.areaM2,
  perimeterM: a.currentVersion.perimeterM, vertexCount: a.currentVersion.vertexCount, vertexTable, geometry: a.currentVersion.geometry,
});

/** Geração de planta de delimitação, de percurso ou de relevo (Épico 07): opções, enquadramento, prévias e emissão de revisão. */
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

  const [kind, setKind] = useState<GenKind>(KIND_PARAM[params.get('tipo') ?? ''] ?? 'DELIMITATION');
  const [relief, setRelief] = useState<ReliefOptions>({ interval: null, hypsometric: true });
  const [source, setSource] = useState<'validated' | 'current' | null>(null);
  const [areaIds, setAreaIds] = useState<Set<string>>(new Set());
  const [tableIds, setTableIds] = useState<string[]>([]);
  const [elementTypeIds, setElementTypeIds] = useState<Set<string>>(new Set());
  const [lineTypeIds, setLineTypeIds] = useState<Set<string>>(new Set());
  const [sheet, setSheet] = useState<'auto' | SheetSize>('auto');
  const [scale, setScale] = useState<'auto' | number>('auto');
  /** Centro escolhido arrastando a moldura no mapa de enquadramento (null = automático). */
  const [centerOverride, setCenterOverride] = useState<LngLat | null>(null);
  // Fundo automático pela dimensão do projeto (até 999 m: mapa; acima: satélite); o usuário pode fixar um dos dois
  const [basemapChoice, setBasemapChoice] = useState<'auto' | 'satellite' | 'streets'>('auto');
  const [sideLabels, setSideLabels] = useState<SideLabels>(kind === 'ROUTE' ? 'none' : 'all');
  const [responsible, setResponsible] = useState<string | null>(null);
  const [issueDate, setIssueDate] = useState(today());
  const [title, setTitle] = useState(TITLES[kind]);
  const [revisionNotes, setRevisionNotes] = useState('');
  const [preview, setPreview] = useState<{ url: string; key: string; doc: 'plant' | 'report' } | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const initialized = useRef(false);

  // ── Percurso ──
  const [originQuery, setOriginQuery] = useState('');
  const [debouncedQuery] = useDebouncedValue(originQuery, 350);
  const [originOptions, setOriginOptions] = useState<PlaceOption[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [origin, setOrigin] = useState<{ label: string; point: LngLat } | null>(null);
  const [route, setRoute] = useState<RouteData | null>(null);
  const [routing, setRouting] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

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

  // Linhas: todas na delimitação e no relevo (quando carregam depois das áreas)
  const linesInitialized = useRef(false);
  useEffect(() => {
    if (linesInitialized.current || !linesQ.data) return;
    linesInitialized.current = true;
    if (kind !== 'ROUTE') setLineTypeIds(new Set(linesQ.data.map((l) => l.lineTypeId)));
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
    if (kind !== 'ROUTE') setElementTypeIds(new Set(elementsQ.data.map((e) => e.elementTypeId)));
    setResponsible(enterpriseQ.data.responsibleUserId ?? me?.user.id ?? null);
  }, [currentQ.data, validatedQ.data, elementsQ.data, enterpriseQ.data, kind, me]);

  useEffect(() => {
    if (nextQ.data) setRevisionNotes((n) => n || (nextQ.data[kind] === 0 ? 'Emissão inicial' : ''));
  }, [nextQ.data, kind]);

  const resetFraming = () => { setSheet('auto'); setScale('auto'); setCenterOverride(null); };

  const changeKind = (k: GenKind) => {
    setKind(k);
    setTitle(TITLES[k]);
    setBasemapChoice('auto');
    setSideLabels(k === 'ROUTE' ? 'none' : 'all');
    setElementTypeIds(k === 'ROUTE' ? new Set() : new Set(elements.map((e) => e.elementTypeId)));
    setLineTypeIds(k === 'ROUTE' ? new Set() : new Set(lines.map((l) => l.lineTypeId)));
    resetFraming();
    setPicking(false);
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
  // Destino do percurso: o ponto do empreendimento; sem ele, o centro das áreas escolhidas
  const destinationPoint: LngLat | null = enterprisePoint ?? (chosenAreas.length ? centroid(chosenAreas.flatMap((a) => a.currentVersion.geometry.coordinates[0] as LngLat[])) : null);
  const destinationKey = destinationPoint?.join(',');

  // Sugestões de endereço enquanto digita (perto do empreendimento primeiro)
  useEffect(() => {
    if (kind !== 'ROUTE' || debouncedQuery.trim().length < 3 || debouncedQuery === origin?.label) { setOriginOptions([]); setSearchError(null); return; }
    const ctrl = new AbortController();
    setSearching(true);
    searchPlaces(debouncedQuery, destinationPoint, ctrl.signal)
      .then((opts) => { setOriginOptions(opts); setSearchError(opts.length ? null : 'Nenhum endereço encontrado. Inclua número, bairro ou cidade, ou marque a partida no mapa.'); })
      .catch((e) => { if ((e as Error).name !== 'AbortError') { setOriginOptions([]); setSearchError((e as Error).message); } })
      .finally(() => { if (!ctrl.signal.aborted) setSearching(false); });
    return () => ctrl.abort();
  }, [debouncedQuery, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rota traçada assim que há partida e destino
  useEffect(() => {
    if (kind !== 'ROUTE' || !origin || !destinationPoint || !enterprise) { setRoute(null); return; }
    const ctrl = new AbortController();
    setRouting(true);
    setRouteError(null);
    computeRoute(origin, { label: enterprise.name, point: destinationPoint }, ctrl.signal)
      .then((r) => { setRoute(r); setCenterOverride(null); })
      .catch((e) => { if ((e as Error).name !== 'AbortError') { setRoute(null); setRouteError((e as Error).message); } })
      .finally(() => { if (!ctrl.signal.aborted) setRouting(false); });
    return () => ctrl.abort();
  }, [origin, destinationKey, kind, enterprise?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const chooseOrigin = async (value: string) => {
    const opt = originOptions.find((o) => optionValue(o) === value);
    if (!opt) return;
    const typed = [opt.label, opt.detail].filter(Boolean).join(' — ');
    setOriginQuery(typed);
    setOriginOptions([]);
    setSearchError(null);
    try {
      setSearching(true);
      const place = await resolvePlace(opt);
      setOrigin(place);
      setOriginQuery(place.label);
    } catch (e) {
      setSearchError((e as Error).message);
    } finally {
      setSearching(false);
    }
  };

  const pickOrigin = async (p: LngLat) => {
    setPicking(false);
    const coords = `${p[1].toFixed(6)}, ${p[0].toFixed(6)}`;
    let label = `Ponto marcado no mapa (${coords})`;
    try {
      const r = await reverseGeocode(p[1], p[0]);
      if (r) label = [[r.street, r.number].filter(Boolean).join(', '), r.district, [r.city, r.state].filter(Boolean).join('/')].filter(Boolean).join(' — ') || label;
    } catch {
      // sem endereço: fica a coordenada
    }
    setOrigin({ label, point: p });
    setOriginQuery(label);
  };

  const clearOrigin = () => { setOrigin(null); setOriginQuery(''); setRoute(null); setRouteError(null); setSearchError(null); };

  /** Pontos que a planta precisa mostrar (definem a folha, a escala e o centro automáticos). */
  const contentPoints = useMemo(() => {
    const pts: LngLat[] = chosenAreas.flatMap((a) => a.currentVersion.geometry.coordinates[0] as LngLat[]);
    if (kind === 'ROUTE') {
      if (destinationPoint) pts.push(destinationPoint);
      if (route) pts.push(...route.geometry, route.origin.point);
    }
    chosenElements.forEach((e) => pts.push([e.longitude, e.latitude]));
    chosenLines.forEach((l) => l.coordinates.forEach((c) => pts.push(c)));
    return pts;
  }, [chosenAreas, chosenElements, chosenLines, kind, route, destinationKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const layout = useMemo(() => {
    const auto = autoLayout(kind === 'ROUTE' ? 'ROUTE' : 'DELIMITATION', contentPoints);
    if (!auto) return null;
    const sheetSize = sheet === 'auto' ? auto.sheet : sheet;
    const autoScale = sheet === 'auto' ? auto.scaleDenominator : fittingScale(sheetSize, auto.widthM, auto.heightM, kind === 'ROUTE' ? ROUTE_PADDING : 1.15);
    const scaleDenominator = scale !== 'auto' ? scale : autoScale;
    const center = centerOverride ?? auto.center;
    const utm = suggestedUtm(kind === 'ROUTE' && destinationPoint ? destinationPoint : centroid(contentPoints));
    return {
      sheetSize, scaleDenominator, autoScale, center, zone: utm.zone!, hemisphere: utm.hemisphere!, epsg: epsgOf(utm), auto,
      extentM: maxExtentMeters(contentPoints), autoBasemap: autoBasemap(contentPoints),
      fit: frameFit(sheetSize, scaleDenominator, center, contentPoints), corners: frameCorners(sheetSize, scaleDenominator, center),
    };
  }, [contentPoints, kind, sheet, scale, centerOverride]); // eslint-disable-line react-hooks/exhaustive-deps

  // Percurso: o que importa são as vias, então o fundo automático é o mapa
  const basemap = basemapChoice === 'auto' ? (kind === 'ROUTE' ? 'streets' : layout?.autoBasemap ?? 'streets') : basemapChoice;
  const revision = nextQ.data?.[kind] ?? 0;
  const hasContent = kind === 'ROUTE' ? !!route : chosenAreas.length > 0;
  const ready = !!enterprise && !!layout && !!responsibleName && !missingCrea && hasContent;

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
    route: kind === 'ROUTE' && route ? route : undefined,
    draft,
  });

  const specKey = ready ? JSON.stringify({ ...buildSpec(true), revisionNotes: null }) : '';
  const stale = !!preview && preview.key !== specKey;

  const generatePreview = async (doc: 'plant' | 'report' = 'plant') => {
    setProgress('Preparando…');
    try {
      const bytes = doc === 'report' ? (await buildPlantReport(buildSpec(true), setProgress)).bytes : await buildPlantPdf(buildSpec(true), setProgress);
      if (preview) URL.revokeObjectURL(preview.url);
      setPreview({ url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' })), key: specKey, doc });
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
        layout: {
          basemap, sideLabels, center: layout!.center, zone: layout!.zone, hemisphere: layout!.hemisphere,
          ...(kind === 'RELIEF' ? { relief } : {}), ...(kind === 'ROUTE' && route ? { route } : {}),
        },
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
      // O relatório técnico sai junto, gerado do mesmo registro (não é arquivado: sai igual a cada geração)
      let report = true;
      try {
        setProgress(`Gerando o ${REPORT_LABELS[record.kind].toLowerCase()}…`);
        const r = await buildPlantReport(spec, setProgress);
        savePdf(r.bytes, r.fileName);
      } catch {
        report = false;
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
      if (!report) notifyError(null, `A planta foi emitida, mas o ${REPORT_LABELS[r.kind].toLowerCase()} não foi gerado. Use "Relatório" na lista de plantas.`);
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
          Depois de emitida ela não pode ser alterada; ajustes geram uma nova revisão. Junto com a planta é baixado o {REPORT_LABELS[kind].toLowerCase()}.
          {layout && !layout.fit.fits && <><br /><b>Atenção:</b> parte do projeto fica fora da folha nesta escala.</>}
        </Text>
      ),
      labels: { confirm: 'Emitir e baixar PDFs', cancel: 'Cancelar' },
      onConfirm: () => issue.mutate(),
    });

  // ── Mapa de enquadramento ──
  const framePolygons = useMemo(() => chosenAreas.map((a) => ({ id: a.id, coordinates: a.currentVersion.geometry.coordinates, color: a.areaType.color })), [chosenAreas]);
  const frameLines = useMemo(() => {
    const list: Array<{ id: string; coordinates: LngLat[]; color: string; width?: number; dashed?: boolean }> = chosenLines.map((l) => ({ id: l.id, coordinates: l.coordinates, color: l.lineType.color }));
    if (kind === 'ROUTE' && route) {
      list.push({ id: 'route', coordinates: route.geometry, color: ROUTE_COLOR, width: 4 });
      if (lastMileM(route) > 20) list.push({ id: 'last-mile', coordinates: [route.geometry[route.geometry.length - 1], route.destination.point], color: ROUTE_COLOR, width: 2.5, dashed: true });
    }
    return list;
  }, [chosenLines, kind, route]);
  const framePoints = useMemo(() => {
    const list: FrameMapPoint[] = chosenElements.map((e) => ({ id: e.id, point: [e.longitude, e.latitude], text: e.elementType.code.slice(0, 2), color: e.elementType.color, title: e.name }));
    if (kind === 'ROUTE') {
      if (origin) list.push({ id: 'origin', point: origin.point, text: 'A', color: '#15803d', title: `Partida: ${origin.label}` });
      if (destinationPoint) list.push({ id: 'destination', point: destinationPoint, text: 'B', color: '#c62828', title: `Destino: ${enterprise?.name ?? ''}` });
    }
    return list;
  }, [chosenElements, kind, origin, destinationKey, enterprise?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const fitKey = `${kind}|${layout?.sheetSize}|${layout?.scaleDenominator}|${route?.computedAt ?? ''}|${chosenAreas.length}`;

  if (enterpriseQ.isLoading || currentQ.isLoading || validatedQ.isLoading || elementsQ.isLoading || linesQ.isLoading || !source) return <LoadingBlock />;
  if (!enterprise) return null;

  const teamOptions = team.length ? team.map((m) => ({ value: m.id, label: m.crea ? `${m.name} · ${m.crea}` : m.name })) : me ? [{ value: me.user.id, label: me.user.name }] : [];
  const unvalidatedCount = currentAreas.length - validatedAreas.length;
  const fill = layout ? Math.max(layout.fit.widthPct, layout.fit.heightPct) : 0;
  const fitStatus = !layout ? null : !layout.fit.fits
    ? { color: 'red', text: 'Parte do projeto fica fora da folha: afaste (−) ou use uma folha maior.' }
    : fill < 40 ? { color: 'yellow', text: 'Sobra bastante espaço: aproxime (+) para mais detalhe.' }
    : { color: 'teal', text: 'Projeto inteiro na folha.' };
  const missingText = kind === 'ROUTE'
    ? (!destinationPoint ? 'Informe a localização do empreendimento (ou selecione uma área) para servir de destino.' : 'Informe o endereço de partida para traçar o percurso.')
    : 'Selecione ao menos uma área.';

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
                <SegmentedControl fullWidth value={kind} onChange={(v) => changeKind(v as GenKind)} data={[{ value: 'DELIMITATION', label: 'Delimitação' }, { value: 'ROUTE', label: 'Percurso' }, { value: 'RELIEF', label: 'Relevo' }]} />
                <TextInput label="Título" value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
              </Stack>
            </Card>

            {kind === 'ROUTE' && (
              <Card withBorder padding="md">
                <Title order={6} mb="xs">Percurso</Title>
                <Stack gap="xs">
                  <Autocomplete
                    label="Partida" withAsterisk
                    placeholder="Endereço, local ou coordenadas (lat, long)"
                    leftSection={<IconMapPin size={16} color="#15803d" />}
                    rightSection={searching ? <Loader size={14} /> : origin ? <ActionIcon variant="subtle" color="gray" size="sm" onClick={clearOrigin} aria-label="Limpar partida"><IconX size={14} /></ActionIcon> : null}
                    value={originQuery}
                    onChange={(v) => { setOriginQuery(v); if (origin && v !== origin.label) setOrigin(null); }}
                    data={originOptions.map(optionValue)}
                    filter={({ options }) => options}
                    onOptionSubmit={chooseOrigin}
                    renderOption={({ option }) => {
                      const o = originOptions.find((x) => optionValue(x) === option.value);
                      return <div><Text fz="sm">{o?.label ?? option.value}</Text>{o?.detail && <Text fz="xs" c="dimmed">{o.detail}</Text>}</div>;
                    }}
                    comboboxProps={{ withinPortal: true }}
                    error={searchError ?? undefined}
                    description={originOptions.some((o) => o.placeId) ? 'Sugestões do Google Maps'
                      : originOptions.length && googleIssue() ? `Google Maps indisponível (${googleIssue()}). Sugestões do OpenStreetMap.` : undefined}
                    data-testid="route-origin"
                  />
                  <Group gap="xs">
                    <Button size="xs" variant={picking ? 'filled' : 'light'} leftSection={<IconCurrentLocation size={14} />} onClick={() => setPicking((p) => !p)}>
                      {picking ? 'Clique no mapa…' : 'Marcar partida no mapa'}
                    </Button>
                  </Group>
                  <TextInput
                    label="Destino" readOnly variant="filled" leftSection={<IconMapPin size={16} color="#c62828" />}
                    value={destinationPoint ? `${enterprise.name}${enterprisePoint ? '' : ' (centro das áreas)'}` : 'Sem localização cadastrada'}
                    description={enterprisePoint ? 'Ponto de localização do empreendimento' : undefined}
                  />
                  {routing && <Group gap="xs"><Loader size="xs" /><Text fz="sm">Traçando a rota…</Text></Group>}
                  {routeError && <Alert variant="light" color="red" p="xs" fz="sm">{routeError}</Alert>}
                  {route && !routing && <RouteSummary route={route} />}
                </Stack>
              </Card>
            )}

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
                  description="Áreas com vértices numerados, tabela de coordenadas e memorial descritivo"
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
              <Group justify="space-between" mb="xs">
                <Title order={6}>Folha e enquadramento</Title>
                <Button size="compact-xs" variant="subtle" leftSection={<IconFocusCentered size={14} />} onClick={resetFraming} disabled={sheet === 'auto' && scale === 'auto' && !centerOverride}>
                  Ajustar automaticamente
                </Button>
              </Group>
              <Select label="Folha (ABNT, paisagem)" value={sheet} allowDeselect={false} onChange={(v) => { setSheet((v ?? 'auto') as 'auto' | SheetSize); setScale('auto'); }}
                data={[{ value: 'auto', label: `Automática${layout ? ` (${layout.auto.sheet})` : ''}` }, ...SHEET_SIZES.map((s) => ({ value: s, label: s }))]} />
              <Text fz="sm" fw={500} mt="sm" mb={4}>Escala</Text>
              <Group gap={6} wrap="nowrap">
                <Tooltip label="Afastar (mostra mais terreno)">
                  <ActionIcon variant="default" size="lg" aria-label="Afastar" disabled={!layout} onClick={() => layout && setScale(stepScale(layout.scaleDenominator, 1))}><IconMinus size={16} /></ActionIcon>
                </Tooltip>
                <Select
                  style={{ flex: 1 }} aria-label="Escala" value={scale === 'auto' ? 'auto' : String(scale)} allowDeselect={false} searchable
                  onChange={(v) => setScale(!v || v === 'auto' ? 'auto' : Number(v))}
                  data={[{ value: 'auto', label: `Automática${layout ? ` (${scaleLabel(layout.autoScale)})` : ''}` }, ...STANDARD_SCALES.map((s) => ({ value: String(s), label: scaleLabel(s) }))]}
                />
                <Tooltip label="Aproximar (mais detalhe)">
                  <ActionIcon variant="default" size="lg" aria-label="Aproximar" disabled={!layout} onClick={() => layout && setScale(stepScale(layout.scaleDenominator, -1))}><IconPlus size={16} /></ActionIcon>
                </Tooltip>
              </Group>
              {layout && fitStatus && (
                <Box mt="sm">
                  <Group justify="space-between" mb={4}>
                    <Text fz="xs" c="dimmed">Ocupação da moldura do mapa</Text>
                    <Text fz="xs" fw={600}>{Math.round(fill)}%</Text>
                  </Group>
                  <Progress value={Math.min(100, fill)} color={fitStatus.color} size="sm" />
                  <Text fz="xs" c={fitStatus.color === 'teal' ? 'dimmed' : fitStatus.color === 'red' ? 'red' : 'orange'} mt={4}>{fitStatus.text}</Text>
                </Box>
              )}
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
                  description={kind === 'ROUTE' ? 'Automático: mapa (vias e nomes de ruas)' : layout ? `Maior dimensão do projeto: ${formatMeters(layout.extentM)} — automático usa mapa até 999 m e satélite acima` : 'Automático: mapa até 999 m de extensão, satélite acima'}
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
              {layout && <Text fz="xs" c="dimmed" mt="xs">SIRGAS 2000 / UTM {layout.zone}{layout.hemisphere} (EPSG:{layout.epsg})</Text>}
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
          <Stack>
            <Card withBorder padding="md">
              <Group justify="space-between" mb="xs">
                <div>
                  <Title order={5}>Enquadramento</Title>
                  <Text fz="xs" c="dimmed">
                    {picking ? 'Clique no mapa para marcar a partida.' : 'O retângulo tracejado é a moldura do mapa na folha. Arraste-o para reposicionar; use − e + para mudar a escala.'}
                  </Text>
                </div>
                {layout && <Badge variant="light" size="lg">{layout.sheetSize} · {scaleLabel(layout.scaleDenominator)}</Badge>}
              </Group>
              <PlantFrameMap
                height={380}
                basemap={basemap}
                frame={layout?.corners ?? null}
                onFrameMove={setCenterOverride}
                polygons={framePolygons}
                lines={frameLines}
                points={framePoints}
                onPick={picking ? pickOrigin : undefined}
                fitKey={fitKey}
              />
            </Card>

            <Card withBorder padding="md">
              <Group justify="space-between" mb="sm">
                <div>
                  <Title order={5}>Prévia</Title>
                  <Text fz="xs" c="dimmed">{layout ? `${layout.sheetSize} paisagem · ${scaleLabel(layout.scaleDenominator)} · ${rev(revision)}` : missingText}</Text>
                </div>
                <Group gap="xs">
                  <Button variant="light" leftSection={<IconEye size={16} />} onClick={() => generatePreview()} disabled={!ready || !!progress} loading={!!progress && !issue.isPending}>
                    {preview?.doc === 'plant' ? 'Atualizar prévia' : 'Prévia da planta'}
                  </Button>
                  <Button variant="light" leftSection={<IconFileText size={16} />} onClick={() => generatePreview('report')} disabled={!ready || !!progress}>
                    Prévia do relatório
                  </Button>
                  {can('plants.issue') && (
                    <Button leftSection={<IconFileCheck size={16} />} onClick={confirmIssue} disabled={!ready || !!progress || !issueDate} loading={issue.isPending}>
                      Emitir {rev(revision)}
                    </Button>
                  )}
                </Group>
              </Group>
              {!ready && <Alert variant="light" color="yellow" mb="sm">{hasContent ? 'Informe o responsável técnico.' : missingText}</Alert>}
              {stale && <Alert variant="light" color="slateBlue" mb="sm" p="xs">As opções mudaram. Atualize a prévia para conferir.</Alert>}
              {progress && <Group gap="xs" mb="sm"><Loader size="xs" /><Text fz="sm">{progress}</Text></Group>}
              <Box style={{ height: '78vh', border: '1px solid var(--mantine-color-default-border)', borderRadius: 8, overflow: 'hidden', background: 'var(--mantine-color-gray-1)' }}>
                {preview ? (
                  <iframe title={preview.doc === 'report' ? 'Prévia do relatório' : 'Prévia da planta'} src={preview.url} style={{ width: '100%', height: '100%', border: 0 }} data-testid="plant-preview" />
                ) : (
                  <Stack h="100%" align="center" justify="center" gap={4}>
                    <Text c="dimmed" fz="sm">Clique em “Prévia da planta” ou “Prévia do relatório” para revisar antes de emitir.</Text>
                    <Text c="dimmed" fz="xs">A prévia leva alguns segundos (carrega a imagem de fundo na resolução de impressão).</Text>
                  </Stack>
                )}
              </Box>
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>
    </>
  );
}

const optionValue = (o: PlaceOption) => `${o.label}${o.detail ? ` — ${o.detail}` : ''}`;

/** Resumo do percurso traçado: distância, tempo, vias principais e avisos. */
function RouteSummary({ route }: { route: RouteData }) {
  const roads = mainRoads(route, 3);
  const last = lastMileM(route);
  return (
    <Box p="xs" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 8 }} data-testid="route-summary">
      <Group gap="xs" mb={4}>
        <IconRoute size={18} color={ROUTE_COLOR} />
        <Text fw={700}>{formatDistance(route.distanceM)}</Text>
        <Text c="dimmed">·</Text>
        <Text fw={600}>{formatDuration(route.durationS)}</Text>
        <Text fz="xs" c="dimmed">({route.steps.length} etapas)</Text>
      </Group>
      {roads.length > 0 && <Text fz="xs" c="dimmed">Via {roads.map((r) => r.name).join(', ')}</Text>}
      <Group gap={4} mt={4}>
        {route.hasHighway && <Badge size="xs" variant="light">Rodovia</Badge>}
        {route.hasToll && <Badge size="xs" variant="light" color="orange">Pedágio</Badge>}
        {route.hasFerry && <Badge size="xs" variant="light" color="cyan">Balsa</Badge>}
      </Group>
      {last > 100 && (
        <Text fz="xs" c="orange" mt={4}>
          O ponto do empreendimento fica a {formatDistance(last)} da via mapeada mais próxima; o trecho final sai tracejado (acesso a confirmar em campo).
        </Text>
      )}
    </Box>
  );
}
