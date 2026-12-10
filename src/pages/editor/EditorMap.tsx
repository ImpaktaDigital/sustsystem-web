import { Checkbox, SegmentedControl } from '@mantine/core';
import maplibregl, { type GeoJSONSource, type Map as MlMap, type Marker } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { Area, LineStyle, PolygonGeometry } from '../../api/types';
import { centroid, edgesOf, formatHa, formatM2, formatMeters, polygonMetrics, segment, type LngLat } from '../../lib/geodesy';
import { BASEMAPS, BRAZIL_CENTER, buildStyle } from '../../map/basemaps';
import { useSatelliteFallback } from '../../map/imageryCoverage';
import { SatelliteFallbackNote } from '../../map/SatelliteFallbackNote';
import { autoBasemap } from '../../plants/layout';
import { symbolSvg, type SymbolShape } from '../../lib/symbols';
import { dashPattern } from '../../lib/lineStyles';

export type EditorMode = 'view' | 'draw' | 'edit' | 'measure' | 'place' | 'line';

export interface LineFeature {
  id: string;
  name: string;
  coordinates: LngLat[];
  color: string;
  style: LineStyle;
  width: number;
}

const LINE_STYLES: LineStyle[] = ['SOLID', 'DASHED', 'DOTTED', 'DASH_DOT'];

export interface ElementMarker {
  id: string;
  name: string;
  position: LngLat;
  shape: SymbolShape;
  color: string;
  code: string;
}

interface Props {
  areas: Area[];
  /** Área em edição: some da camada de áreas e aparece como rascunho. */
  editingAreaId: string | null;
  selectedAreaId: string | null;
  onSelectArea: (id: string | null) => void;
  mode: EditorMode;
  ring: LngLat[];
  holes: LngLat[][];
  closed: boolean;
  /** Mostra os vértices numerados (também em modo de visualização, para conferência). */
  showVertices: boolean;
  selectedVertex: number | null;
  onSelectVertex: (index: number | null) => void;
  onAddVertex: (point: LngLat) => void;
  onCloseRing: () => void;
  onMoveVertex: (index: number, point: LngLat) => void;
  onInsertVertex: (index: number, point: LngLat) => void;
  onRemoveVertex: (index: number) => void;
  measure: LngLat[];
  onMeasureAdd: (point: LngLat) => void;
  ghost: PolygonGeometry | null;
  onCursor: (point: LngLat | null) => void;
  fit: { key: number; bounds: [LngLat, LngLat] } | null;
  center: LngLat | null;
  /** Elementos pontuais (símbolos). */
  elements: ElementMarker[];
  selectedElementId: string | null;
  /** Elemento que pode ser arrastado (selecionado e editável). */
  draggableElementId: string | null;
  onSelectElement: (id: string) => void;
  onMoveElement: (id: string, point: LngLat) => void;
  /** Clique no mapa no modo "posicionar elemento". */
  onPlace: (point: LngLat) => void;
  /** Linhas do empreendimento (a selecionada aparece como rascunho, com os pontos). */
  lines: LineFeature[];
  selectedLineId: string | null;
  /** Pontos da linha nova ou selecionada. */
  linePoints: LngLat[];
  lineEditable: boolean;
  onSelectLine: (id: string) => void;
  /** Clique no mapa no modo "linha". */
  onLinePoint: (point: LngLat) => void;
  onMoveLinePoint: (index: number, point: LngLat) => void;
  onFinishLine: () => void;
}

const DRAFT_COLOR = '#f97316';
/** Acima disso os vértices viram uma camada simples (sem marcadores arrastáveis), por desempenho. */
const MAX_HTML_VERTICES = 400;
/** Acima disso os rótulos de lado poluiriam o mapa (ex.: KML com milhares de vértices): fica só a área. */
const MAX_EDGE_LABELS = 150;
const MEASURES_KEY = 'editor.showMeasures';

interface MeasureLayer { markers: Marker[]; rubber: Marker | null; show: boolean }

const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
const closeRing = (r: LngLat[]) => [...r, r[0]];

/** Mapa do editor geográfico: áreas por tipo, rascunho editável, medição e comparação de versões. */
export function EditorMap(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const [ready, setReady] = useState(false);
  // Fundo inicial pela regra das plantas: até 999 m de extensão → mapa; a partir de 1 km → satélite
  const [basemap, setBasemap] = useState<string>(() => autoBasemap([
    ...props.areas.flatMap((a) => a.currentVersion.geometry.coordinates[0].map(([x, y]) => [x, y] as LngLat)),
    ...props.elements.map((e) => e.position),
    ...(props.center ? [props.center] : []),
  ]));
  const markers = useRef<Marker[]>([]);
  const cursorRef = useRef<LngLat | null>(null);
  const [showMeasures, setShowMeasures] = useState(() => {
    try { return localStorage.getItem(MEASURES_KEY) !== '0'; } catch { return true; }
  });
  const measures = useRef<MeasureLayer>({ markers: [], rubber: null, show: showMeasures });
  measures.current.show = showMeasures;

  // ── Inicialização ──
  useEffect(() => {
    if (!container.current) return;
    const m = new maplibregl.Map({
      container: container.current,
      style: buildStyle(basemap),
      center: props.center ?? BRAZIL_CENTER,
      zoom: props.center ? 16 : 3.4,
      attributionControl: { compact: true },
      doubleClickZoom: false,
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 140 }), 'bottom-left');

    m.on('load', () => {
      const empty = fc([]);
      ['areas', 'ghost', 'draft', 'rubber', 'measure', 'vertex-dots', 'lines', 'line-draft'].forEach((id) => m.addSource(id, { type: 'geojson', data: empty }));
      m.addLayer({ id: 'areas-fill', type: 'fill', source: 'areas', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'selected'], 0.38, 0.22] } });
      m.addLayer({ id: 'areas-line', type: 'line', source: 'areas', paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'selected'], 3.5, 2] } });
      // Linhas: uma camada por traço (o padrão do traço não varia por feição no MapLibre)
      m.addLayer({ id: 'lines-casing', type: 'line', source: 'lines', layout: { 'line-cap': 'butt' }, paint: { 'line-color': '#ffffff', 'line-opacity': 0.55, 'line-width': ['+', ['get', 'width'], 2] } });
      LINE_STYLES.forEach((style) => {
        const dash = dashPattern(style);
        m.addLayer({
          id: `lines-${style}`, type: 'line', source: 'lines', filter: ['==', ['get', 'style'], style],
          paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], ...(dash.length ? { 'line-dasharray': dash } : {}) },
        });
      });
      m.addLayer({ id: 'lines-hit', type: 'line', source: 'lines', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 12 } });
      m.addLayer({ id: 'line-draft-casing', type: 'line', source: 'line-draft', paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': 0.75 } });
      m.addLayer({ id: 'line-draft', type: 'line', source: 'line-draft', paint: { 'line-color': DRAFT_COLOR, 'line-width': 3 } });
      m.addLayer({ id: 'ghost-line', type: 'line', source: 'ghost', paint: { 'line-color': '#ffffff', 'line-width': 2.5, 'line-dasharray': [2, 2] } });
      m.addLayer({ id: 'draft-fill', type: 'fill', source: 'draft', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': DRAFT_COLOR, 'fill-opacity': 0.25 } });
      m.addLayer({ id: 'draft-casing', type: 'line', source: 'draft', paint: { 'line-color': '#ffffff', 'line-width': 5, 'line-opacity': 0.7 } });
      m.addLayer({ id: 'draft-line', type: 'line', source: 'draft', paint: { 'line-color': DRAFT_COLOR, 'line-width': 2.5 } });
      m.addLayer({ id: 'rubber-line', type: 'line', source: 'rubber', paint: { 'line-color': DRAFT_COLOR, 'line-width': 2, 'line-dasharray': [1.5, 1.5] } });
      m.addLayer({ id: 'vertex-dots', type: 'circle', source: 'vertex-dots', paint: { 'circle-radius': 3.5, 'circle-color': '#fff', 'circle-stroke-color': DRAFT_COLOR, 'circle-stroke-width': 2 } });
      m.addLayer({ id: 'measure-line', type: 'line', source: 'measure', paint: { 'line-color': '#facc15', 'line-width': 3, 'line-dasharray': [2, 1] } });
      m.addLayer({ id: 'measure-points', type: 'circle', source: 'measure', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 4, 'circle-color': '#facc15', 'circle-stroke-color': '#000', 'circle-stroke-width': 1 } });
      setReady(true);
    });

    m.on('click', (e) => {
      const p = latest.current;
      const point: LngLat = [e.lngLat.lng, e.lngLat.lat];
      if (p.mode === 'draw') {
        // Ignora o 2º clique do duplo clique (mesmo lugar do último vértice)
        const last = p.ring[p.ring.length - 1];
        if (last) {
          const px = m.project(last);
          if (Math.hypot(px.x - e.point.x, px.y - e.point.y) < 5) return;
        }
        p.onAddVertex(point);
        return;
      }
      if (p.mode === 'measure') return p.onMeasureAdd(point);
      if (p.mode === 'line') {
        const last = p.linePoints[p.linePoints.length - 1];
        if (last) {
          const px = m.project(last);
          if (Math.hypot(px.x - e.point.x, px.y - e.point.y) < 5) return;
        }
        return p.onLinePoint(point);
      }
      if (p.mode === 'place') return p.onPlace(point);
      if (p.mode === 'edit') return p.onSelectVertex(null);
      const lineHit = m.queryRenderedFeatures(e.point, { layers: ['lines-hit'] })[0];
      if (lineHit?.properties?.id) return p.onSelectLine(lineHit.properties.id as string);
      const hit = m.queryRenderedFeatures(e.point, { layers: ['areas-fill'] })[0];
      p.onSelectArea((hit?.properties?.id as string) ?? null);
    });
    m.on('dblclick', (e) => {
      if (latest.current.mode === 'draw') {
        e.preventDefault();
        latest.current.onCloseRing();
      } else if (latest.current.mode === 'line') {
        e.preventDefault();
        latest.current.onFinishLine();
      }
    });

    let frame = 0;
    m.on('mousemove', (e) => {
      cursorRef.current = [e.lngLat.lng, e.lngLat.lat];
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const p = latest.current;
        p.onCursor(cursorRef.current);
        updateRubber(m, p, cursorRef.current, measures.current);
        if (p.mode === 'view') {
          const over = m.getLayer('areas-fill') && m.queryRenderedFeatures(e.point, { layers: ['areas-fill', 'lines-hit'] }).length > 0;
          m.getCanvas().style.cursor = over ? 'pointer' : '';
        }
      });
    });
    m.getCanvas().addEventListener('mouseleave', () => {
      cursorRef.current = null;
      latest.current.onCursor(null);
      updateRubber(m, latest.current, null, measures.current);
    });

    map.current = m;
    return () => {
      markers.current.forEach((mk) => mk.remove());
      measures.current.markers.forEach((mk) => mk.remove());
      measures.current.rubber?.remove();
      m.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Mapa base ── (sem foto de satélite na vista → mapa, até a foto voltar a existir)
  const noImagery = useSatelliteFallback(map, basemap === 'satellite', ready);
  const shown = noImagery ? 'streets' : basemap;
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    BASEMAPS.forEach((b) => m.setLayoutProperty(`basemap-${b.id}`, 'visibility', b.id === shown ? 'visible' : 'none'));
  }, [shown, ready]);

  // ── Cursor conforme o modo ──
  useEffect(() => {
    const m = map.current;
    if (m) m.getCanvas().style.cursor = props.mode === 'draw' || props.mode === 'measure' || props.mode === 'place' || props.mode === 'line' ? 'crosshair' : '';
  }, [props.mode]);

  // ── Áreas ──
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const features = props.areas
      .filter((a) => a.id !== props.editingAreaId)
      .map((a) => ({
        type: 'Feature' as const,
        geometry: a.currentVersion.geometry,
        properties: { id: a.id, color: a.areaType.color, selected: a.id === props.selectedAreaId },
      }));
    (m.getSource('areas') as GeoJSONSource).setData(fc(features));
  }, [props.areas, props.editingAreaId, props.selectedAreaId, ready]);

  // ── Linhas ──
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const editingId = props.linePoints.length ? props.selectedLineId : null;
    const features = props.lines
      .filter((l) => l.id !== editingId && l.coordinates.length >= 2)
      .map((l) => ({
        type: 'Feature' as const,
        geometry: { type: 'LineString' as const, coordinates: l.coordinates },
        properties: { id: l.id, color: l.color, style: l.style, width: l.width },
      }));
    (m.getSource('lines') as GeoJSONSource).setData(fc(features));
  }, [props.lines, props.selectedLineId, props.linePoints.length, ready]);

  // ── Linha nova/selecionada: traço, pontos arrastáveis e medida de cada trecho ──
  const lineMarkers = useRef<Marker[]>([]);
  const lineLabels = useRef<Marker[]>([]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    lineMarkers.current.forEach((mk) => mk.remove());
    lineMarkers.current = [];
    const pts = props.linePoints;
    setLineDraft(m, pts);
    drawLineLabels(m, lineLabels, showMeasures ? pts : []);
    pts.forEach((coord, i) => {
      const el = document.createElement('div');
      el.className = 'vx vx-line';
      el.textContent = String(i + 1);
      el.title = i === 0 ? 'Ponto inicial' : i === pts.length - 1 ? 'Ponto final' : `Ponto ${i + 1}`;
      const mk = new maplibregl.Marker({ element: el, draggable: props.lineEditable }).setLngLat(coord).addTo(m);
      el.addEventListener('click', (ev) => ev.stopPropagation());
      mk.on('drag', () => {
        const ll = mk.getLngLat();
        const preview = latest.current.linePoints.map((c, j) => (j === i ? ([ll.lng, ll.lat] as LngLat) : c));
        setLineDraft(m, preview);
        drawLineLabels(m, lineLabels, measures.current.show ? preview : []);
      });
      mk.on('dragend', () => {
        const ll = mk.getLngLat();
        latest.current.onMoveLinePoint(i, [ll.lng, ll.lat]);
      });
      lineMarkers.current.push(mk);
    });
    updateRubber(m, props, cursorRef.current, measures.current);
  }, [props.linePoints, props.lineEditable, showMeasures, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Versão para comparação ──
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource('ghost') as GeoJSONSource).setData(fc(props.ghost ? [{ type: 'Feature', geometry: props.ghost, properties: {} }] : []));
  }, [props.ghost, ready]);

  // ── Rascunho (polígono/linha) ──
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    setDraft(m, props.mode === 'view' ? [] : props.ring, props.holes, props.closed);
    updateRubber(m, props, cursorRef.current, measures.current);
  }, [props.ring, props.holes, props.closed, props.mode, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Medidas no mapa: cada lado e a área do polígono em edição ou selecionado ──
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    try { localStorage.setItem(MEASURES_KEY, showMeasures ? '1' : '0'); } catch { /* sem armazenamento */ }
    drawMeasures(m, measures.current, props.showVertices ? props.ring : [], props.closed, props.mode === 'edit');
    updateRubber(m, props, cursorRef.current, measures.current);
  }, [props.ring, props.closed, props.mode, props.showVertices, showMeasures, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Medição ──
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const pts = props.measure;
    (m.getSource('measure') as GeoJSONSource).setData(fc([
      ...(pts.length > 1 ? [{ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: pts }, properties: {} }] : []),
      ...pts.map((c) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: c }, properties: {} })),
    ]));
  }, [props.measure, ready]);

  // ── Vértices numerados e pontos médios (inserção) ──
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    markers.current.forEach((mk) => mk.remove());
    markers.current = [];
    const { ring, mode, closed, selectedVertex, showVertices } = props;
    const dots = m.getSource('vertex-dots') as GeoJSONSource;
    dots.setData(fc([]));
    if (!showVertices || !ring.length) return;

    const editable = mode === 'edit' || mode === 'draw';
    if (ring.length > MAX_HTML_VERTICES) {
      dots.setData(fc(ring.map((c) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: c }, properties: {} }))));
      return;
    }

    ring.forEach((coord, i) => {
      const el = document.createElement('div');
      el.className = 'vx';
      if (i === selectedVertex) el.classList.add('vx-selected');
      if (mode === 'draw' && i === 0 && ring.length >= 3) el.classList.add('vx-closable');
      el.textContent = String(i + 1);
      el.title = mode === 'draw' && i === 0 && ring.length >= 3 ? 'Clique para fechar o polígono' : `Vértice ${i + 1}`;
      let dragged = false;
      const mk = new maplibregl.Marker({ element: el, draggable: editable }).setLngLat(coord).addTo(m);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (dragged) return;
        const p = latest.current;
        if (p.mode === 'draw' && i === 0 && p.ring.length >= 3) p.onCloseRing();
        else p.onSelectVertex(i);
      });
      el.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        if (latest.current.mode === 'edit') latest.current.onRemoveVertex(i);
      });
      mk.on('dragstart', () => {
        dragged = true;
        markers.current.forEach((other) => other.getElement().classList.contains('vx-mid') && (other.getElement().style.display = 'none'));
      });
      mk.on('drag', () => {
        const ll = mk.getLngLat();
        const preview = latest.current.ring.map((c, j) => (j === i ? ([ll.lng, ll.lat] as LngLat) : c));
        setDraft(m, preview, latest.current.holes, latest.current.closed);
        drawMeasures(m, measures.current, preview, latest.current.closed, latest.current.mode === 'edit');
      });
      mk.on('dragend', () => {
        const ll = mk.getLngLat();
        latest.current.onMoveVertex(i, [ll.lng, ll.lat]);
        setTimeout(() => (dragged = false), 0);
      });
      markers.current.push(mk);
    });

    if (mode === 'edit' && closed) {
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        const mid: LngLat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const el = document.createElement('div');
        el.className = 'vx-mid';
        el.title = 'Clique ou arraste para inserir um vértice';
        let dragged = false;
        const mk = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(mid).addTo(m);
        el.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (!dragged) latest.current.onInsertVertex(i + 1, mid);
        });
        mk.on('dragstart', () => (dragged = true));
        mk.on('dragend', () => {
          const ll = mk.getLngLat();
          latest.current.onInsertVertex(i + 1, [ll.lng, ll.lat]);
        });
        markers.current.push(mk);
      });
    }
  }, [props.ring, props.mode, props.closed, props.selectedVertex, props.showVertices, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Elementos pontuais ──
  const elementMarkers = useRef<Marker[]>([]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    elementMarkers.current.forEach((mk) => mk.remove());
    elementMarkers.current = props.elements.map((el) => {
      const wrapper = document.createElement('div');
      wrapper.className = `el-marker${el.id === props.selectedElementId ? ' el-selected' : ''}`;
      wrapper.innerHTML = symbolSvg(el.shape, el.color, el.code, 24);
      const label = document.createElement('span');
      label.className = 'el-label';
      label.textContent = el.name;
      wrapper.appendChild(label);
      wrapper.title = el.name;
      wrapper.setAttribute('aria-label', `Elemento ${el.name}`);
      const draggable = el.id === props.draggableElementId;
      const mk = new maplibregl.Marker({ element: wrapper, draggable, anchor: 'center', offset: [0, 0] }).setLngLat(el.position).addTo(m);
      let dragged = false;
      wrapper.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (!dragged && latest.current.mode !== 'draw' && latest.current.mode !== 'measure' && latest.current.mode !== 'line') latest.current.onSelectElement(el.id);
      });
      mk.on('dragstart', () => (dragged = true));
      mk.on('dragend', () => {
        const ll = mk.getLngLat();
        latest.current.onMoveElement(el.id, [ll.lng, ll.lat]);
        setTimeout(() => (dragged = false), 0);
      });
      return mk;
    });
  }, [props.elements, props.selectedElementId, props.draggableElementId, ready]);

  // ── Enquadramento ──
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !props.fit) return;
    const [sw, ne] = props.fit.bounds;
    if (sw[0] === ne[0] && sw[1] === ne[1]) m.flyTo({ center: sw, zoom: Math.max(m.getZoom(), 16) });
    else m.fitBounds([sw, ne], { padding: 80, maxZoom: 18, duration: 800 });
  }, [props.fit?.key, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div ref={container} data-testid="editor-map" style={{ position: 'absolute', inset: 0 }} />
      <SegmentedControl
        className="map-basemap-toggle"
        size="xs"
        value={basemap}
        onChange={setBasemap}
        data={BASEMAPS.map((b) => ({ value: b.id, label: b.label }))}
        aria-label="Mapa base"
      />
      {noImagery && <SatelliteFallbackNote />}
      <Checkbox className="map-measures-toggle" size="xs" label="Medidas no mapa" checked={showMeasures} onChange={(e) => setShowMeasures(e.currentTarget.checked)} />
    </div>
  );
}

function setDraft(m: MlMap, ring: LngLat[], holes: LngLat[][], closed: boolean) {
  const source = m.getSource('draft') as GeoJSONSource | undefined;
  if (!source) return;
  let feature: GeoJSON.Feature | null = null;
  if (closed && ring.length >= 3) {
    feature = { type: 'Feature', geometry: { type: 'Polygon', coordinates: [closeRing(ring), ...holes.map(closeRing)] }, properties: {} };
  } else if (ring.length >= 2) {
    feature = { type: 'Feature', geometry: { type: 'LineString', coordinates: ring }, properties: {} };
  }
  source.setData(fc(feature ? [feature] : []));
}

function label(className: string, html: string) {
  const el = document.createElement('div');
  el.className = className;
  el.innerHTML = html;
  return el;
}

/**
 * Rótulos de medida: comprimento de cada lado no ponto médio e área no centro. Reaproveita os marcadores quando a
 * quantidade não muda (arrastar vértice atualiza a cada movimento sem recriar o DOM).
 */
function drawMeasures(m: MlMap, layer: MeasureLayer, ring: LngLat[], closed: boolean, editMode: boolean) {
  const isClosed = closed && ring.length >= 3;
  const items: Array<{ at: LngLat; cls: string; html: string }> = [];
  if (layer.show && ring.length >= 2) {
    const edges = edgesOf(ring, isClosed);
    if (edges.length <= MAX_EDGE_LABELS) edges.forEach((e) => items.push({ at: e.mid, cls: 'mx-edge', html: formatMeters(e.lengthM) }));
    if (isClosed) {
      const { areaM2, perimeterM } = polygonMetrics(ring);
      items.push({ at: centroid(ring)!, cls: 'mx-area', html: `${areaM2 >= 10_000 ? formatHa(areaM2) : formatM2(areaM2)}<small>perímetro ${formatMeters(perimeterM)}</small>` });
    }
  }
  if (layer.markers.length !== items.length) {
    layer.markers.forEach((mk) => mk.remove());
    // No modo de ajuste o ponto médio tem a alça de inserir vértice: o rótulo do lado fica logo abaixo dela.
    layer.markers = items.map((it) => new maplibregl.Marker({ element: label(it.cls, it.html), offset: it.cls === 'mx-edge' && editMode ? [0, 15] : [0, 0] }).setLngLat(it.at).addTo(m));
    return;
  }
  items.forEach((it, i) => {
    const mk = layer.markers[i];
    mk.setLngLat(it.at);
    mk.setOffset(it.cls === 'mx-edge' && editMode ? [0, 15] : [0, 0]);
    const el = mk.getElement();
    if (el.innerHTML !== it.html) el.innerHTML = it.html;
  });
}

/** Linha elástica do último vértice até o cursor (e de volta ao primeiro) durante o desenho, com a medida do trecho. */
function updateRubber(m: MlMap, p: Props, cursor: LngLat | null, layer: MeasureLayer) {
  const source = m.getSource('rubber') as GeoJSONSource | undefined;
  if (!source) return;
  const lineMode = p.mode === 'line' && p.linePoints.length > 0;
  const active = (p.mode === 'draw' && !p.closed && p.ring.length > 0) || lineMode ? !!cursor : false;
  if (active && layer.show && cursor) {
    const last = lineMode ? p.linePoints[p.linePoints.length - 1] : p.ring[p.ring.length - 1];
    const text = formatMeters(segment(last, cursor).distanceM);
    if (!layer.rubber) layer.rubber = new maplibregl.Marker({ element: label('mx-rubber', text), anchor: 'bottom-left', offset: [12, -6] }).setLngLat(cursor).addTo(m);
    else { layer.rubber.setLngLat(cursor); layer.rubber.getElement().textContent = text; }
  } else if (layer.rubber) {
    layer.rubber.remove();
    layer.rubber = null;
  }
  if (!active || !cursor) return source.setData(fc([]));
  if (lineMode) {
    source.setData(fc([{ type: 'Feature', geometry: { type: 'LineString', coordinates: [p.linePoints[p.linePoints.length - 1], cursor] }, properties: {} }]));
    return;
  }
  const coords = p.ring.length >= 2 ? [p.ring[p.ring.length - 1], cursor, p.ring[0]] : [p.ring[0], cursor];
  source.setData(fc([{ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} }]));
}

function setLineDraft(m: MlMap, points: LngLat[]) {
  const source = m.getSource('line-draft') as GeoJSONSource | undefined;
  if (!source) return;
  source.setData(fc(points.length >= 2 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: points }, properties: {} }] : []));
}

/** Comprimento de cada trecho da linha em edição, no ponto médio. */
function drawLineLabels(m: MlMap, ref: { current: Marker[] }, points: LngLat[]) {
  const edges = edgesOf(points, false);
  if (ref.current.length !== edges.length) {
    ref.current.forEach((mk) => mk.remove());
    ref.current = edges.map((e) => new maplibregl.Marker({ element: label('mx-edge', formatMeters(e.lengthM)), offset: [0, 14] }).setLngLat(e.mid).addTo(m));
    return;
  }
  edges.forEach((e, i) => {
    ref.current[i].setLngLat(e.mid);
    const el = ref.current[i].getElement();
    const html = formatMeters(e.lengthM);
    if (el.innerHTML !== html) el.innerHTML = html;
  });
}
