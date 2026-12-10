import maplibregl from 'maplibre-gl';
import { buildStyle } from '../map/basemaps';
import { satelliteCoverage } from '../map/imageryCoverage';
import type { LngLat } from '../lib/geodesy';
import { HYPSO_RAMP, TERRARIUM_URL } from './relief';

/**
 * Renderiza o mapa de fundo da planta fora da tela, no tamanho exato da moldura (mm × dpi), e devolve um JPEG.
 * Os vetores (áreas, símbolos, textos) não entram aqui: são desenhados no PDF, nítidos em qualquer zoom.
 * Se o satélite não tiver foto em parte do recorte (blocos "Map data not yet available"), usa o mapa:
 * o fundo efetivamente usado volta em `basemap`, para o crédito da imagem no PDF.
 */
export async function renderBasemap(opts: {
  center: LngLat;
  zoom: number;
  widthMm: number;
  heightMm: number;
  dpi: number;
  basemap: 'satellite' | 'streets';
  /** Planta de relevo: sombreamento + (opcional) cores por altitude entre min e max, com o mapa de ruas esmaecido por cima. */
  relief?: { min: number; max: number; hypsometric: boolean };
  timeoutMs?: number;
}): Promise<{ jpeg: Uint8Array; basemap: 'satellite' | 'streets' }> {
  const width = Math.round((opts.widthMm / 25.4) * opts.dpi);
  const height = Math.round((opts.heightMm / 25.4) * opts.dpi);
  let basemap = opts.basemap;
  if (basemap === 'satellite') {
    // Recorte aproximado (Web Mercator, zoom em blocos de 512 px) — suficiente para saber se há foto
    const degPerPx = 360 / (512 * 2 ** opts.zoom);
    const halfLon = (width / 2) * degPerPx;
    const halfLat = (height / 2) * degPerPx * Math.cos((opts.center[1] * Math.PI) / 180);
    const cov = await satelliteCoverage([opts.center[0] - halfLon, opts.center[1] - halfLat, opts.center[0] + halfLon, opts.center[1] + halfLat], opts.zoom);
    // Num documento impresso nenhum bloco de aviso é aceitável; sem rede para verificar, mantém o satélite
    if (cov !== null && cov < 0.98) basemap = 'streets';
  }
  const container = document.createElement('div');
  Object.assign(container.style, { position: 'fixed', left: '-100000px', top: '0', width: `${width}px`, height: `${height}px`, pointerEvents: 'none' });
  document.body.appendChild(container);

  // Sem transição entre imagens (senão a captura pode pegar blocos semitransparentes, escuros no JPEG) e fundo claro
  const style = buildStyle(basemap);
  for (const layer of style.layers) if (layer.type === 'raster') layer.paint = { ...layer.paint, 'raster-fade-duration': 0 };
  style.layers.unshift({ id: 'fundo', type: 'background', paint: { 'background-color': '#f2efe9' } });
  if (opts.relief) applyRelief(style, opts.relief);

  const map = new maplibregl.Map({
    container,
    style,
    center: opts.center,
    zoom: opts.zoom,
    interactive: false,
    attributionControl: false,
    pixelRatio: 1,
    canvasContextAttributes: { preserveDrawingBuffer: true },
    fadeDuration: 0,
    maxZoom: 24,
    maxCanvasSize: [16384, 16384],
  });

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Tempo esgotado ao carregar a imagem de fundo. Verifique a conexão e tente novamente.')), opts.timeoutMs ?? 90_000);
      map.once('error', (e) => console.warn('Mapa de fundo:', e.error?.message));
      map.once('load', () => {
        // "idle" = todas as imagens visíveis carregadas e desenhadas
        if (map.loaded()) { clearTimeout(timer); resolve(); return; }
        map.once('idle', () => { clearTimeout(timer); resolve(); });
      });
    });
    const dataUrl = map.getCanvas().toDataURL('image/jpeg', 0.88);
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    return { jpeg: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)), basemap };
  } finally {
    map.remove();
    container.remove();
  }
}

/** Camadas da planta de relevo: cores hipsométricas, sombreamento (luz do noroeste) e ruas esmaecidas para referência. */
function applyRelief(style: ReturnType<typeof buildStyle>, r: { min: number; max: number; hypsometric: boolean }) {
  style.sources.dem = { type: 'raster-dem', tiles: [TERRARIUM_URL], tileSize: 256, encoding: 'terrarium', maxzoom: 13 };
  const streets = style.layers.find((l) => l.id === 'basemap-streets');
  const others = style.layers.filter((l) => l.type === 'raster');
  for (const l of others) l.layout = { ...l.layout, visibility: 'none' };
  const span = Math.max(1, r.max - r.min);
  const layers: typeof style.layers = [];
  if (r.hypsometric) {
    layers.push({
      id: 'hipsometria', type: 'color-relief', source: 'dem',
      paint: { 'color-relief-color': ['interpolate', ['linear'], ['elevation'], ...HYPSO_RAMP.flatMap(([t, c]) => [r.min + t * span, c])], 'color-relief-opacity': 0.85 },
    } as never);
  }
  layers.push({ id: 'sombreamento', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.55, 'hillshade-shadow-color': '#3b3226', 'hillshade-highlight-color': '#ffffff', 'hillshade-illumination-direction': 315 } } as never);
  if (streets) layers.push({ ...streets, id: 'ruas-referencia', layout: { visibility: 'visible' }, paint: { 'raster-opacity': 0.28, 'raster-saturation': -1, 'raster-fade-duration': 0 } } as never);
  style.layers.push(...layers);
}
