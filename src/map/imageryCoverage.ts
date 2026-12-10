/**
 * Cobertura da imagem de satélite (Esri World Imagery).
 *
 * Em regiões do interior a Esri não tem foto nos zooms mais próximos e, em vez de falhar, devolve um bloco
 * cinza "Map data not yet available". O serviço `tilemap` da própria Esri diz, bloco a bloco, se existe foto
 * (1) ou não (0) — com ele decidimos trocar o satélite pelo mapa só onde a foto realmente falta.
 * A mesma regra existe no app (sustsystem-app/src/lib/imageryCoverage.ts).
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Map as MlMap } from 'maplibre-gl';

const TILEMAP = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tilemap';
/** Mesmo maxzoom da fonte de satélite (acima disso o MapLibre amplia o bloco do zoom 19). */
const SATELLITE_MAXZOOM = 19;
/** Até este zoom de bloco a imagem cobre o país inteiro: não vale a consulta. */
const ALWAYS_COVERED_ZOOM = 13;
/** Maior janela aceita pelo tilemap sem "ajustar" a posição. */
const MAX_WINDOW = 32;

/** Fração mínima da área visível com foto para manter o satélite na tela. */
export const MIN_SATELLITE_COVERAGE = 0.8;

/** [oeste, sul, leste, norte] */
export type Bounds = [number, number, number, number];

const lonToX = (lon: number, n: number) => Math.floor(((lon + 180) / 360) * n);
const latToY = (lat: number, n: number) => {
  const r = (Math.max(-85.05, Math.min(85.05, lat)) * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n);
};

/**
 * Zoom dos blocos de 256 px que o MapLibre carrega num zoom de mapa (o zoom do mapa é medido em blocos de 512 px,
 * por isso +1; fontes raster arredondam).
 */
export const tileZoomFor = (mapZoom: number) => Math.max(0, Math.min(SATELLITE_MAXZOOM, Math.round(mapZoom + 1)));

const cache = new Map<string, Promise<number[] | null>>();

function fetchTilemap(z: number, top: number, left: number, h: number, w: number): Promise<number[] | null> {
  const key = `${z}/${top}/${left}/${h}/${w}`;
  let hit = cache.get(key);
  if (!hit) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    hit = fetch(`${TILEMAP}/${key}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { data?: number[]; valid?: boolean } | null) => (j?.valid !== false && Array.isArray(j?.data) ? j.data : null))
      .catch(() => null)
      .finally(() => clearTimeout(timer));
    // Falha de rede não fica em cache: tenta de novo no próximo movimento
    hit.then((d) => { if (!d) cache.delete(key); });
    cache.set(key, hit);
  }
  return hit;
}

/**
 * Fração (0–1) dos blocos visíveis que têm foto de satélite, ou `null` se não deu para saber (sem rede).
 * Áreas grandes são amostradas por uma janela central de até 32×32 blocos.
 */
export async function satelliteCoverage(bounds: Bounds, mapZoom: number, maxWindow = MAX_WINDOW): Promise<number | null> {
  const z = tileZoomFor(mapZoom);
  if (z <= ALWAYS_COVERED_ZOOM) return 1;
  const n = 2 ** z;
  let x0 = Math.max(0, lonToX(bounds[0], n));
  let x1 = Math.min(n - 1, lonToX(bounds[2], n));
  let y0 = Math.max(0, latToY(bounds[3], n));
  let y1 = Math.min(n - 1, latToY(bounds[1], n));
  const win = Math.min(maxWindow, MAX_WINDOW);
  if (x1 - x0 + 1 > win) { x0 = Math.floor((x0 + x1 + 1 - win) / 2); x1 = x0 + win - 1; }
  if (y1 - y0 + 1 > win) { y0 = Math.floor((y0 + y1 + 1 - win) / 2); y1 = y0 + win - 1; }
  const data = await fetchTilemap(z, y0, x0, y1 - y0 + 1, x1 - x0 + 1);
  if (!data?.length) return null;
  return data.filter((v) => v === 1).length / data.length;
}

/**
 * Acompanha o mapa e diz se o satélite deve ser trocado pelo mapa na vista atual.
 * `active` = o usuário (ou o padrão da tela) quer satélite. Volta sozinho ao satélite quando a foto aparece.
 */
export function useSatelliteFallback(mapRef: RefObject<MlMap | null>, active: boolean, ready = true): boolean {
  const [missing, setMissing] = useState(false);
  const seq = useRef(0);
  useEffect(() => {
    const m = mapRef.current;
    if (!m || !ready || !active) {
      setMissing(false);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      const id = ++seq.current;
      const b = m.getBounds();
      const cov = await satelliteCoverage([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], m.getZoom());
      if (id === seq.current && cov !== null) setMissing(cov < MIN_SATELLITE_COVERAGE);
    };
    const check = () => {
      clearTimeout(timer);
      timer = setTimeout(run, 200);
    };
    void run();
    m.on('moveend', check);
    return () => {
      seq.current++;
      clearTimeout(timer);
      m.off('moveend', check);
    };
  }, [mapRef, active, ready]);
  return missing;
}
