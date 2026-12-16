import { SegmentedControl } from '@mantine/core';
import maplibregl, { type GeoJSONSource, type Map as MlMap, type Marker } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { LngLat } from '../../lib/geodesy';
import { BASEMAPS, BRAZIL_CENTER, buildStyle } from '../../map/basemaps';

/** Cor do percurso (mesma da planta impressa). */
export const ROUTE_COLOR = '#1d5fbf';

export interface FrameMapPoint {
  id: string;
  point: LngLat;
  /** Letra ou número no marcador (A = partida, B = destino). */
  text: string;
  color: string;
  title?: string;
}

interface Props {
  height?: number | string;
  basemap: 'satellite' | 'streets';
  /** Moldura do mapa da folha (cantos geográficos); arrastável quando `onFrameMove` existe. */
  frame: LngLat[] | null;
  onFrameMove?: (center: LngLat) => void;
  /** Arrastar um canto da moldura: fator de tamanho (>1 = área maior = escala menor de detalhe). */
  onFrameResize?: (factor: number) => void;
  polygons: Array<{ id: string; coordinates: number[][][]; color: string }>;
  lines: Array<{ id: string; coordinates: LngLat[]; color: string; width?: number; dashed?: boolean }>;
  points: FrameMapPoint[];
  /** Clique no mapa (ex.: marcar a partida do percurso). Com ele ativo o cursor vira mira. */
  onPick?: (point: LngLat) => void;
  /** Reenquadra a vista (moldura + dados) sempre que mudar. */
  fitKey: string;
  /** Aproximação máxima ao enquadrar (padrão 18). */
  maxZoom?: number;
}

type Fc = GeoJSON.FeatureCollection;
const fc = (features: GeoJSON.Feature[]): Fc => ({ type: 'FeatureCollection', features });

/**
 * Mapa de enquadramento do gerador de plantas: mostra o que cabe na folha (retângulo da moldura do mapa na escala escolhida)
 * sobre as áreas, linhas e o percurso. Arrastar a moldura muda o centro da planta; arrastar um canto muda o tamanho (a escala).
 */
export function PlantFrameMap({ height = 360, basemap, frame, onFrameMove, onFrameResize, polygons, lines, points, onPick, fitKey, maxZoom = 18 }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<'satellite' | 'streets'>(basemap);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const moveRef = useRef(onFrameMove);
  moveRef.current = onFrameMove;
  const resizeRef = useRef(onFrameResize);
  resizeRef.current = onFrameResize;
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => setView(basemap), [basemap]);

  useEffect(() => {
    if (!container.current) return;
    const m = new maplibregl.Map({ container: container.current, style: buildStyle(basemap), center: BRAZIL_CENTER, zoom: 3, attributionControl: { compact: true }, maxZoom: 19 });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.current = m;
    m.on('load', () => {
      m.addSource('areas', { type: 'geojson', data: fc([]) });
      m.addSource('lines', { type: 'geojson', data: fc([]) });
      m.addSource('frame', { type: 'geojson', data: fc([]) });
      m.addLayer({ id: 'areas-fill', type: 'fill', source: 'areas', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.25 } });
      m.addLayer({ id: 'areas-line', type: 'line', source: 'areas', paint: { 'line-color': ['get', 'color'], 'line-width': 2 } });
      m.addLayer({ id: 'lines-casing', type: 'line', source: 'lines', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': ['+', ['get', 'width'], 3], 'line-opacity': 0.8 } });
      m.addLayer({ id: 'lines-solid', type: 'line', source: 'lines', filter: ['!', ['get', 'dashed']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'] } });
      m.addLayer({ id: 'lines-dashed', type: 'line', source: 'lines', filter: ['get', 'dashed'], paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-dasharray': [2, 1.5] } });
      // Fora da moldura fica esmaecido; a moldura em si é a "alça" para arrastar
      m.addLayer({ id: 'frame-mask', type: 'fill', source: 'frame', filter: ['==', ['get', 'part'], 'mask'], paint: { 'fill-color': '#1f2933', 'fill-opacity': 0.32 } });
      m.addLayer({ id: 'frame-fill', type: 'fill', source: 'frame', filter: ['==', ['get', 'part'], 'frame'], paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.01 } });
      m.addLayer({ id: 'frame-line', type: 'line', source: 'frame', filter: ['==', ['get', 'part'], 'frame'], paint: { 'line-color': '#c2410c', 'line-width': 2.5, 'line-dasharray': [3, 1.5] } });
      // Alças dos cantos: arrastar muda o tamanho da área (a escala)
      m.addLayer({ id: 'frame-handles', type: 'circle', source: 'frame', filter: ['==', ['get', 'part'], 'handle'], paint: { 'circle-radius': 7, 'circle-color': '#ffffff', 'circle-stroke-color': '#c2410c', 'circle-stroke-width': 2.5 } });
      setReady(true);
    });

    // Arrastar a moldura desloca a área; arrastar um canto muda o tamanho (em pixels; o resultado vai ao soltar)
    let drag: { mode: 'move' | 'resize'; start: maplibregl.Point; corners: LngLat[]; center: maplibregl.Point; startDist: number } | null = null;
    const transformed = (corners: LngLat[], f: (p: maplibregl.Point) => [number, number]) => corners.map((c) => {
      const q = m.unproject(f(m.project(c)));
      return [q.lng, q.lat] as LngLat;
    });
    const factorOf = (pt: maplibregl.Point) => (drag ? Math.min(20, Math.max(0.05, pt.dist(drag.center) / drag.startDist)) : 1);
    const preview = (pt: maplibregl.Point) => {
      if (!drag) return [];
      const d = drag;
      if (d.mode === 'move') return transformed(d.corners, (p) => [p.x + pt.x - d.start.x, p.y + pt.y - d.start.y]);
      const k = factorOf(pt);
      return transformed(d.corners, (p) => [d.center.x + (p.x - d.center.x) * k, d.center.y + (p.y - d.center.y) * k]);
    };
    // Durante o arraste o ponteiro pode sair do mapa (o canto fica perto da borda): acompanha pela janela
    const pointOf = (ev: MouseEvent | TouchEvent) => {
      const r = m.getCanvas().getBoundingClientRect();
      const t = 'touches' in ev ? (ev.touches[0] ?? ev.changedTouches[0]) : ev;
      return new maplibregl.Point(t.clientX - r.left, t.clientY - r.top);
    };
    const onWinMove = (ev: MouseEvent | TouchEvent) => {
      if (!drag) return;
      (m.getSource('frame') as GeoJSONSource | undefined)?.setData(frameData(preview(pointOf(ev))));
    };
    const onWinUp = (ev: MouseEvent | TouchEvent) => {
      window.removeEventListener('mousemove', onWinMove);
      window.removeEventListener('touchmove', onWinMove);
      window.removeEventListener('mouseup', onWinUp);
      window.removeEventListener('touchend', onWinUp);
      if (!drag) return;
      const pt = pointOf(ev);
      const { mode } = drag;
      const c = preview(pt);
      const k = factorOf(pt);
      drag = null;
      m.getCanvas().style.cursor = '';
      if (mode === 'resize') resizeRef.current?.(k);
      // Centro da moldura = média dos cantos (retângulo em Mercator; diferença desprezível na extensão de uma planta)
      else moveRef.current?.([(c[0][0] + c[2][0]) / 2, (c[0][1] + c[2][1]) / 2]);
    };
    const begin = (mode: 'move' | 'resize') => (e: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      const cb = mode === 'move' ? moveRef.current : resizeRef.current;
      if (!cb || !frameRef.current || pickRef.current) return;
      // No canto, o mesmo clique chega à alça e ao quadro: vale a alça
      if (mode === 'move' && m.queryRenderedFeatures(e.point, { layers: ['frame-handles'] }).length) return;
      if (drag && !(mode === 'resize' && drag.mode === 'move')) return;
      e.preventDefault();
      const corners = frameRef.current;
      const px = corners.map((c) => m.project(c));
      const center = new maplibregl.Point((px[0].x + px[2].x) / 2, (px[0].y + px[2].y) / 2);
      const first = !drag;
      drag = { mode, start: e.point, corners, center, startDist: Math.max(1, e.point.dist(center)) };
      m.getCanvas().style.cursor = mode === 'move' ? 'grabbing' : 'nwse-resize';
      if (first) {
        window.addEventListener('mousemove', onWinMove);
        window.addEventListener('touchmove', onWinMove, { passive: true });
        window.addEventListener('mouseup', onWinUp);
        window.addEventListener('touchend', onWinUp);
      }
    };
    m.on('mousedown', 'frame-handles', begin('resize'));
    m.on('touchstart', 'frame-handles', begin('resize'));
    m.on('mousedown', 'frame-fill', begin('move'));
    m.on('touchstart', 'frame-fill', begin('move'));
    // Cursor: seta de redimensionar no canto, mão no quadro
    m.on('mousemove', (e) => {
      if (drag || pickRef.current || !m.getLayer('frame-handles')) return;
      const onHandle = !!resizeRef.current && m.queryRenderedFeatures(e.point, { layers: ['frame-handles'] }).length > 0;
      const onFrame = !onHandle && !!moveRef.current && m.queryRenderedFeatures(e.point, { layers: ['frame-fill'] }).length > 0;
      m.getCanvas().style.cursor = onHandle ? 'nwse-resize' : onFrame ? 'grab' : '';
    });
    m.on('click', (e) => { if (pickRef.current) pickRef.current([e.lngLat.lng, e.lngLat.lat]); });
    // Cantos da moldura em pixels (atributo de apoio aos testes de ponta a ponta)
    const sync = () => {
      if (!container.current) return;
      container.current.dataset.frameCorners = frameRef.current ? JSON.stringify(frameRef.current.map((c) => { const p = m.project(c); return [Math.round(p.x), Math.round(p.y)]; })) : '';
    };
    m.on('moveend', sync);
    m.on('idle', sync);
    return () => {
      window.removeEventListener('mousemove', onWinMove);
      window.removeEventListener('touchmove', onWinMove);
      window.removeEventListener('mouseup', onWinUp);
      window.removeEventListener('touchend', onWinUp);
      m.remove();
      map.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    for (const b of BASEMAPS) m.setLayoutProperty(`basemap-${b.id}`, 'visibility', b.id === view ? 'visible' : 'none');
  }, [view, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource('areas') as GeoJSONSource).setData(fc(polygons.map((p) => ({ type: 'Feature', properties: { color: p.color }, geometry: { type: 'Polygon', coordinates: p.coordinates } }))));
    (m.getSource('lines') as GeoJSONSource).setData(fc(lines.map((l) => ({ type: 'Feature', properties: { color: l.color, width: l.width ?? 2, dashed: !!l.dashed }, geometry: { type: 'LineString', coordinates: l.coordinates } }))));
  }, [polygons, lines, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource('frame') as GeoJSONSource).setData(frame ? frameData(frame) : fc([]));
  }, [frame, ready]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    markers.current.forEach((mk) => mk.remove());
    markers.current = points.map((p) => {
      const el = document.createElement('div');
      Object.assign(el.style, {
        width: '24px', height: '24px', borderRadius: '50%', background: p.color, color: '#fff', border: '2px solid #fff', boxShadow: '0 1px 4px rgba(0,0,0,.45)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', font: '700 12px system-ui, sans-serif',
      });
      el.textContent = p.text;
      if (p.title) el.title = p.title;
      return new maplibregl.Marker({ element: el }).setLngLat(p.point).addTo(m);
    });
  }, [points]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    m.getCanvas().style.cursor = onPick ? 'crosshair' : '';
  }, [onPick]);

  // Enquadra a moldura e os dados quando a folha, a escala ou o conteúdo mudam
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const all: LngLat[] = [...(frameRef.current ?? []), ...points.map((p) => p.point), ...lines.flatMap((l) => l.coordinates), ...polygons.flatMap((p) => p.coordinates[0] as LngLat[])];
    if (!all.length) return;
    const b = new maplibregl.LngLatBounds(all[0], all[0]);
    all.forEach((p) => b.extend(p));
    m.fitBounds(b, { padding: 28, maxZoom, duration: 300 });
  }, [fitKey, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ position: 'relative', height, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--mantine-color-default-border)' }}>
      <div ref={container} style={{ position: 'absolute', inset: 0 }} data-testid="plant-frame-map" />
      <SegmentedControl
        size="xs" value={view} onChange={(v) => setView(v as 'satellite' | 'streets')}
        data={[{ value: 'streets', label: 'Mapa' }, { value: 'satellite', label: 'Satélite' }]}
        style={{ position: 'absolute', left: 8, top: 8, zIndex: 2, boxShadow: '0 1px 4px rgba(0,0,0,.25)' }}
      />
    </div>
  );
}

/** Moldura + máscara (mundo com furo na moldura) para esmaecer o que fica fora da folha. */
function frameData(corners: LngLat[]): Fc {
  const ring = [...corners, corners[0]];
  const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  return fc([
    { type: 'Feature', properties: { part: 'mask' }, geometry: { type: 'Polygon', coordinates: [world, [...ring].reverse()] } },
    { type: 'Feature', properties: { part: 'frame' }, geometry: { type: 'Polygon', coordinates: [ring] } },
    ...corners.map((c): GeoJSON.Feature => ({ type: 'Feature', properties: { part: 'handle' }, geometry: { type: 'Point', coordinates: c } })),
  ]);
}
