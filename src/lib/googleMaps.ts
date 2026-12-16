import type { LngLat } from './geodesy';

/**
 * Carrega a Maps JavaScript API do Google uma única vez por página (pt-BR, região Brasil).
 * A chave é de navegador: pública por natureza, protegida no Google Cloud pela restrição de referenciador HTTP
 * (domínios do SustSystem) e de API (só Maps JavaScript API).
 */
let loading: Promise<typeof google.maps> | null = null;
let loadedKey: string | null = null;

export function loadGoogleMaps(key: string): Promise<typeof google.maps> {
  if (loading && loadedKey === key) return loading;
  loadedKey = key;
  loading = new Promise<typeof google.maps>((resolve, reject) => {
    const w = window as unknown as Record<string, unknown>;
    if (w.google && (w.google as typeof google).maps?.Map) return resolve((w.google as typeof google).maps);
    const cb = `__sustGoogleMaps${Date.now()}`;
    const timer = window.setTimeout(() => fail(new Error('O Google Maps demorou demais para carregar.')), 15_000);
    const fail = (e: Error) => { window.clearTimeout(timer); loading = null; reject(e); };
    w[cb] = () => { window.clearTimeout(timer); delete w[cb]; resolve(google.maps); };
    // Chave recusada (domínio não autorizado, API não ativada, sem faturamento): o Google chama esta função global
    w.gm_authFailure = () => fail(new Error('O Google recusou a chave do mapa (confira as restrições da chave de navegador).'));
    const params = new URLSearchParams({ key, v: 'weekly', language: 'pt-BR', region: 'BR', callback: cb, loading: 'async' });
    const script = Object.assign(document.createElement('script'), { src: `https://maps.googleapis.com/maps/api/js?${params}`, async: true });
    script.onerror = () => fail(new Error('Não foi possível carregar o Google Maps.'));
    document.head.appendChild(script);
  });
  return loading;
}

/** Link para conferir o percurso no próprio Google Maps (abre em nova aba; não usa chave). */
export function googleDirectionsUrl(origin: LngLat, destination: LngLat) {
  const p = new URLSearchParams({ api: '1', origin: `${origin[1]},${origin[0]}`, destination: `${destination[1]},${destination[0]}`, travelmode: 'driving' });
  return `https://www.google.com/maps/dir/?${p}`;
}
