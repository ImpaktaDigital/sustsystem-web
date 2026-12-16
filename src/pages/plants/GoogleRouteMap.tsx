import { Box, Center, Loader, Text } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import type { RouteData } from '../../api/types';
import { type LngLat } from '../../lib/geodesy';
import { loadGoogleMaps } from '../../lib/googleMaps';
import { lastMileM } from '../../lib/routing';
import { ROUTE_COLOR } from './PlantFrameMap';

interface Props {
  apiKey: string;
  height: number;
  origin: LngLat | null;
  destination: LngLat | null;
  route: RouteData | null;
  /** Clique no mapa marca a partida (sem partida ainda, ou com "Marcar no mapa" ativo). */
  picking: boolean;
  onPick: (p: LngLat) => void;
  /** Etapa do roteiro em destaque (o mapa vai até ela). */
  focus: { point: LngLat; key: string } | null;
  /** O Google não carregou: a tela troca pelo mapa OpenStreetMap. */
  onFail: (message: string) => void;
  /** Quadro da folha (cantos); arrastar move (onFrameMove), puxar um canto muda o tamanho (onFrameResize). */
  frame?: LngLat[] | null;
  onFrameMove?: (center: LngLat) => void;
  onFrameResize?: (factor: number) => void;
  /** Reenquadra a vista (rota + quadro) quando muda: folha, escala ou rota. */
  fitKey?: string;
}

const FRAME_COLOR = '#c2410c';
const WORLD = [{ lat: -85, lng: -180 }, { lat: -85, lng: 0 }, { lat: -85, lng: 180 }, { lat: 85, lng: 180 }, { lat: 85, lng: 0 }, { lat: 85, lng: -180 }];
/** Distância aproximada (m) — só para a proporção do redimensionamento. */
const meters = (a: google.maps.LatLngLiteral, b: google.maps.LatLngLiteral) => {
  const k = Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  return Math.hypot((a.lng - b.lng) * k, a.lat - b.lat) * 111_320;
};
const middle = (c: google.maps.LatLngLiteral[]) => ({ lat: (c[0].lat + c[2].lat) / 2, lng: (c[0].lng + c[2].lng) / 2 });
const scaled = (c: google.maps.LatLngLiteral[], k: number) => {
  const m = middle(c);
  return c.map((p) => ({ lat: m.lat + (p.lat - m.lat) * k, lng: m.lng + (p.lng - m.lng) * k }));
};

const ll = ([lng, lat]: LngLat) => ({ lat, lng });
const pin = (g: typeof google.maps, color: string): google.maps.Symbol => ({
  path: g.SymbolPath.CIRCLE, scale: 13, fillColor: color, fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 3,
});

/** Mapa do Google do percurso: partida A (arrastável), destino B, rota e etapa em destaque. */
export function GoogleRouteMap({ apiKey, height, origin, destination, route, picking, onPick, focus, onFail, frame, onFrameMove, onFrameResize, fitKey }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const [g, setG] = useState<typeof google.maps | null>(null);
  const map = useRef<google.maps.Map | null>(null);
  const markers = useRef<{ a?: google.maps.Marker; b?: google.maps.Marker; focus?: google.maps.Marker }>({});
  const lines = useRef<google.maps.Polyline[]>([]);
  const pickRef = useRef({ picking, onPick });
  pickRef.current = { picking, onPick };
  const frameCb = useRef({ onFrameMove, onFrameResize });
  frameCb.current = { onFrameMove, onFrameResize };
  const frameObjs = useRef<{ mask?: google.maps.Polygon; box?: google.maps.Polygon; handles: google.maps.Marker[] }>({ handles: [] });

  // Carrega a API e cria o mapa
  useEffect(() => {
    let alive = true;
    loadGoogleMaps(apiKey)
      .then((maps) => {
        if (!alive || !el.current) return;
        map.current = new maps.Map(el.current, {
          center: destination ? ll(destination) : { lat: -15.78, lng: -47.93 },
          zoom: destination ? 13 : 4,
          mapTypeControl: true,
          mapTypeControlOptions: { mapTypeIds: ['roadmap', 'hybrid'] },
          streetViewControl: false,
          fullscreenControl: true,
          gestureHandling: 'greedy',
          clickableIcons: false,
        });
        map.current.addListener('click', (e: google.maps.MapMouseEvent) => {
          if (e.latLng && pickRef.current.picking) pickRef.current.onPick([e.latLng.lng(), e.latLng.lat()]);
        });
        setG(maps);
      })
      .catch((e: Error) => alive && onFail(e.message));
    return () => { alive = false; };
  }, [apiKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cursor de mira enquanto marca a partida
  useEffect(() => {
    map.current?.setOptions({ draggableCursor: picking ? 'crosshair' : undefined });
  }, [picking, g]);

  // Marcadores A e B
  useEffect(() => {
    if (!g || !map.current) return;
    const m = map.current;
    const place = (key: 'a' | 'b', p: LngLat | null, label: string, color: string, title: string, draggable: boolean) => {
      const cur = markers.current[key];
      if (!p) { cur?.setMap(null); markers.current[key] = undefined; return; }
      if (cur) { cur.setPosition(ll(p)); return; }
      const mk = new g.Marker({ map: m, position: ll(p), label: { text: label, color: '#fff', fontWeight: '700' }, icon: pin(g, color), title, draggable, zIndex: 10 });
      if (draggable) mk.addListener('dragend', (e: google.maps.MapMouseEvent) => e.latLng && pickRef.current.onPick([e.latLng.lng(), e.latLng.lat()]));
      markers.current[key] = mk;
    };
    place('a', origin, 'A', '#15803d', 'Partida — arraste para ajustar', true);
    place('b', destination, 'B', '#c62828', 'Destino: empreendimento', false);
  }, [g, origin?.join(','), destination?.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rota (e trecho final tracejado até o ponto do empreendimento)
  useEffect(() => {
    if (!g || !map.current) return;
    const m = map.current;
    lines.current.forEach((l) => l.setMap(null));
    lines.current = [];
    if (route) {
      lines.current.push(new g.Polyline({ map: m, path: route.geometry.map(ll), strokeColor: '#ffffff', strokeWeight: 8, strokeOpacity: 0.9, zIndex: 1 }));
      lines.current.push(new g.Polyline({ map: m, path: route.geometry.map(ll), strokeColor: ROUTE_COLOR, strokeWeight: 5, zIndex: 2 }));
      if (lastMileM(route) > 20) {
        lines.current.push(new g.Polyline({
          map: m, path: [ll(route.geometry[route.geometry.length - 1]), ll(route.destination.point)], strokeOpacity: 0, zIndex: 2,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: ROUTE_COLOR, scale: 3 }, offset: '0', repeat: '12px' }],
        }));
      }
    }
    fitView();
  }, [g, route?.computedAt, route ? '' : `${origin?.join(',')}|${destination?.join(',')}`, fitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Enquadra o que existe: rota inteira e quadro da folha, ou A e B, ou só o destino. */
  function fitView() {
    if (!g || !map.current) return;
    const m = map.current;
    const pts = [...(route ? [...route.geometry, route.origin.point, route.destination.point] : [origin, destination].filter(Boolean) as LngLat[]), ...(frame ?? [])];
    if (pts.length > 1) {
      const b = new g.LatLngBounds();
      pts.forEach((p) => b.extend(ll(p)));
      m.fitBounds(b, 48);
    } else if (pts.length === 1) {
      m.setCenter(ll(pts[0]));
      m.setZoom(14);
    }
  }

  // Quadro da folha: máscara escurecendo o que fica fora, contorno arrastável e alças nos cantos
  useEffect(() => {
    if (!g || !map.current) return;
    const m = map.current;
    const o = frameObjs.current;
    if (!frame) {
      o.mask?.setMap(null); o.box?.setMap(null); o.handles.forEach((h) => h.setMap(null));
      frameObjs.current = { handles: [] };
      return;
    }
    const corners = frame.map(ll);
    const draw = (c: google.maps.LatLngLiteral[]) => {
      o.mask?.setPaths([WORLD, [...c].reverse()]);
      o.box?.setPath(c);
      o.handles.forEach((h, i) => h.setPosition(c[i]));
    };
    if (!o.box) {
      o.mask = new g.Polygon({ map: m, paths: [WORLD, [...corners].reverse()], strokeOpacity: 0, fillColor: '#1f2933', fillOpacity: 0.3, clickable: false, zIndex: 0 });
      o.box = new g.Polygon({ map: m, paths: corners, strokeColor: FRAME_COLOR, strokeWeight: 2.5, fillColor: '#ffffff', fillOpacity: 0.01, draggable: !!frameCb.current.onFrameMove, zIndex: 3 });
      o.box.addListener('click', (e: google.maps.MapMouseEvent) => {
        if (e.latLng && pickRef.current.picking) pickRef.current.onPick([e.latLng.lng(), e.latLng.lat()]);
      });
      o.box.addListener('drag', () => {
        const c = o.box!.getPath().getArray().map((p) => p.toJSON());
        o.mask?.setPaths([WORLD, [...c].reverse()]);
        o.handles.forEach((h, i) => h.setPosition(c[i]));
      });
      o.box.addListener('dragend', () => {
        const c = middle(o.box!.getPath().getArray().map((p) => p.toJSON()));
        frameCb.current.onFrameMove?.([c.lng, c.lat]);
      });
      o.handles = corners.map((c, i) => {
        const h = new g.Marker({
          map: m, position: c, draggable: true, zIndex: 30, cursor: 'nwse-resize', title: 'Arraste para aumentar ou diminuir a área (muda a escala)',
          icon: { path: g.SymbolPath.CIRCLE, scale: 7, fillColor: '#ffffff', fillOpacity: 1, strokeColor: FRAME_COLOR, strokeWeight: 2.5 },
        });
        let base: google.maps.LatLngLiteral[] = [];
        const factor = (e: google.maps.MapMouseEvent) => {
          const mid = middle(base);
          return e.latLng ? Math.min(20, Math.max(0.05, meters(mid, e.latLng.toJSON()) / Math.max(1, meters(mid, base[i])))) : 1;
        };
        h.addListener('dragstart', () => { base = o.box!.getPath().getArray().map((p) => p.toJSON()); });
        h.addListener('drag', (e: google.maps.MapMouseEvent) => {
          const c = scaled(base, factor(e));
          o.mask?.setPaths([WORLD, [...c].reverse()]);
          o.box?.setPath(c);
          o.handles.forEach((x, j) => { if (j !== i) x.setPosition(c[j]); });
        });
        h.addListener('dragend', (e: google.maps.MapMouseEvent) => {
          const k = factor(e);
          if (frameCb.current.onFrameResize) frameCb.current.onFrameResize(k);
          else draw(base);
        });
        return h;
      });
    } else {
      draw(corners);
    }
    o.box?.setOptions({ draggable: !!onFrameMove && !picking });
  }, [g, frame?.map((c) => c.join(',')).join(';'), picking]); // eslint-disable-line react-hooks/exhaustive-deps

  // Etapa do roteiro em destaque
  useEffect(() => {
    if (!g || !map.current) return;
    markers.current.focus?.setMap(null);
    markers.current.focus = undefined;
    if (!focus) return;
    markers.current.focus = new g.Marker({
      map: map.current, position: ll(focus.point), zIndex: 20,
      icon: { path: g.SymbolPath.CIRCLE, scale: 9, fillColor: '#f59f00', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 },
    });
    map.current.panTo(ll(focus.point));
    if ((map.current.getZoom() ?? 0) < 16) map.current.setZoom(16);
  }, [g, focus?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Box pos="relative" style={{ height, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--mantine-color-default-border)' }}>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} data-testid="google-route-map" />
      {!g && (
        <Center pos="absolute" inset={0} style={{ background: 'var(--mantine-color-body)' }}>
          <Loader size="sm" mr="xs" /><Text fz="sm" c="dimmed">Carregando o Google Maps…</Text>
        </Center>
      )}
    </Box>
  );
}
