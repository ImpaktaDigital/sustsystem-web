import { api, ApiError } from '../api/client';
import type { RouteData, RouteStep } from '../api/types';
import { segment, type LngLat } from './geodesy';

/**
 * Busca de endereços enquanto se digita e cálculo de rota com roteiro guiado em português.
 * Principal: Google Maps Platform (Places + Routes) pela API do SustSystem — a chave fica só no servidor.
 * Reserva, quando a API não tem chave ou o Google falha: Photon (Komoot) e Valhalla (FOSSGIS), ambos sobre o OpenStreetMap,
 * públicos e gratuitos (uso leve e interativo, sem consultas em massa).
 */
const PHOTON_URL = 'https://photon.komoot.io/api/';
const VALHALLA_URL = 'https://valhalla1.openstreetmap.de/route';
export const ROUTE_PROVIDER = 'Valhalla (FOSSGIS) sobre dados do OpenStreetMap';
export const isGoogleRoute = (r: Pick<RouteData, 'provider'>) => /google/i.test(r.provider);

/** A API respondeu que o Google não está configurado (503): não insiste até recarregar a página. */
let googleOff = false;
/** Por que a última consulta ao Google não foi usada (mostrado na tela, para diagnóstico). */
let googleProblem: string | null = null;
export const googleIssue = () => googleProblem;
/** Token da sessão de busca do Google (do primeiro caractere digitado até a escolha), para cobrar como uma sessão só. */
let searchSession: string | null = null;
const newSession = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

function aborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Cancelado', 'AbortError');
}

/** Chama o Google pela API; null = usar a reserva (sem chave, sem permissão ou falha do Google). */
async function viaGoogle<T>(call: () => Promise<T>, signal?: AbortSignal): Promise<T | null> {
  if (googleOff) return null;
  try {
    const out = await call();
    aborted(signal);
    googleProblem = null;
    return out;
  } catch (e) {
    aborted(signal);
    if (e instanceof ApiError && (e.status === 503 || e.status === 403)) googleOff = true;
    googleProblem = e instanceof ApiError ? e.message : 'sem resposta da API';
    // 404 do Google na rota = não há caminho; a reserva tenta mesmo assim (outra malha viária)
    return null;
  }
}

/** Só para os testes. */
export function resetGoogleState() { googleOff = false; googleProblem = null; searchSession = null; }

export interface PlaceOption {
  label: string;
  /** Linha secundária (bairro, município/UF, CEP). */
  detail: string;
  /** Coordenadas — nas sugestões do Google só chegam ao escolher (ver resolvePlace). */
  point?: LngLat;
  /** Sugestão do Google: id do local. */
  placeId?: string;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
}

const UF: Record<string, string> = {
  Acre: 'AC', Alagoas: 'AL', Amapá: 'AP', Amazonas: 'AM', Bahia: 'BA', Ceará: 'CE', 'Distrito Federal': 'DF', 'Espírito Santo': 'ES', Goiás: 'GO',
  Maranhão: 'MA', 'Mato Grosso': 'MT', 'Mato Grosso do Sul': 'MS', 'Minas Gerais': 'MG', Pará: 'PA', Paraíba: 'PB', Paraná: 'PR', Pernambuco: 'PE',
  Piauí: 'PI', 'Rio de Janeiro': 'RJ', 'Rio Grande do Norte': 'RN', 'Rio Grande do Sul': 'RS', Rondônia: 'RO', Roraima: 'RR', 'Santa Catarina': 'SC',
  'São Paulo': 'SP', Sergipe: 'SE', Tocantins: 'TO',
};

/** "lat, long" em graus decimais digitados no campo de busca (ex.: -3.7319, -38.5267). */
export function parseCoordinates(q: string): LngLat | null {
  const m = q.trim().match(/^(-?\d{1,2}(?:[.,]\d+)?)\s*[;,\s]\s*(-?\d{1,3}(?:[.,]\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1].replace(',', '.'));
  const lng = Number(m[2].replace(',', '.'));
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return [lng, lat];
}

/** Rótulo de um resultado do Photon: "Rua X, 123" + "Bairro — Cidade/UF". */
export function placeLabel(p: Record<string, string | undefined>): { label: string; detail: string } {
  const street = p.street ? [p.street, p.housenumber].filter(Boolean).join(', ') : null;
  const name = p.name && p.name !== p.street ? p.name : null;
  const label = [name, street].filter(Boolean).join(' — ') || p.city || p.county || p.state || 'Local';
  const city = p.city ?? p.town ?? p.village ?? p.county;
  const uf = p.state ? UF[p.state] ?? p.state : null;
  const detail = [p.district ?? p.locality, [city, uf].filter(Boolean).join('/'), p.postcode].filter(Boolean).join(' — ');
  return { label, detail };
}

/** Sugestões de endereço para o texto digitado, com prioridade para os resultados perto de `near`. */
export async function searchPlaces(q: string, near: LngLat | null, signal?: AbortSignal): Promise<PlaceOption[]> {
  const coords = parseCoordinates(q);
  if (coords) return [{ label: `Coordenadas ${coords[1].toFixed(6)}, ${coords[0].toFixed(6)}`, detail: 'Latitude, longitude (graus decimais)', point: coords }];
  if (q.trim().length < 3) return [];
  searchSession ??= newSession();
  const session = searchSession;
  const google = await viaGoogle(
    () => api.get<{ placeId: string; label: string; detail: string }[]>('/maps/places', { q: q.trim(), lat: near?.[1], lng: near?.[0], session }),
    signal,
  );
  if (google) return google.map((g) => ({ label: g.label, detail: g.detail, placeId: g.placeId }));
  try {
    return await searchPhoton(q, near, signal);
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error(`A busca de endereços não respondeu${googleProblem ? ` (${googleProblem})` : ''}. Tente de novo em instantes ou marque a partida no mapa.`);
  }
}

/** Coordenadas e endereço completo da sugestão escolhida (as do Google só vêm agora; encerra a sessão de busca). */
export async function resolvePlace(opt: PlaceOption): Promise<{ label: string; point: LngLat }> {
  const label = [opt.label, opt.detail].filter(Boolean).join(' — ');
  if (opt.point) return { label, point: opt.point };
  if (!opt.placeId) throw new Error('Local sem coordenadas');
  const session = searchSession ?? undefined;
  searchSession = null;
  try {
    const place = await api.get<{ label: string; point: LngLat }>(`/maps/places/${encodeURIComponent(opt.placeId)}`, { session });
    return { label: place.label || label, point: place.point };
  } catch {
    throw new Error('Não foi possível obter as coordenadas desse endereço. Tente outra sugestão ou marque a partida no mapa.');
  }
}

async function searchPhoton(q: string, near: LngLat | null, signal?: AbortSignal): Promise<PlaceOption[]> {
  const url = new URL(PHOTON_URL);
  const params: Record<string, string> = { q: q.trim(), limit: '7', lang: 'default', countrycode: 'BR' };
  if (near) Object.assign(params, { lat: String(near[1]), lon: String(near[0]), location_bias_scale: '0.3' });
  url.search = new URLSearchParams(params).toString();
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000) });
  if (!res.ok) throw new Error(`A busca de endereços respondeu ${res.status}`);
  const data = (await res.json()) as { features: PhotonFeature[] };
  const seen = new Set<string>();
  return data.features.flatMap((f) => {
    const { label, detail } = placeLabel(f.properties);
    const key = `${label}|${detail}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ label, detail, point: f.geometry.coordinates as LngLat }];
  });
}

// ───────────── Rota ─────────────

/** Decodifica o traçado do Valhalla (polyline com 6 casas decimais) em [lng, lat]. */
export function decodePolyline6(str: string): LngLat[] {
  const out: LngLat[] = [];
  let index = 0, lat = 0, lng = 0;
  while (index < str.length) {
    for (const which of [0, 1]) {
      let result = 0, shift = 0, b: number;
      do {
        b = str.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta; else lng += delta;
    }
    out.push([lng / 1e6, lat / 1e6]);
  }
  return out;
}

/** Douglas–Peucker em graus, com tolerância em metros (aprox.). Mantém o primeiro e o último ponto. */
export function simplifyLine(points: LngLat[], toleranceM: number): LngLat[] {
  if (points.length < 3) return points;
  const lat0 = (points[0][1] * Math.PI) / 180;
  const kx = 111_320 * Math.cos(lat0);
  const ky = 110_574;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = [points[a][0] * kx, points[a][1] * ky];
    const [bx, by] = [points[b][0] * kx, points[b][1] * ky];
    const len = Math.hypot(bx - ax, by - ay);
    let best = -1, bestD = toleranceM;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = [points[i][0] * kx, points[i][1] * ky];
      const d = len ? Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len : Math.hypot(px - ax, py - ay);
      if (d > bestD) { bestD = d; best = i; }
    }
    if (best > 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return points.filter((_, i) => keep[i]);
}

interface ValhallaManeuver {
  type: number;
  instruction: string;
  street_names?: string[];
  begin_street_names?: string[];
  length: number; // km
  time: number; // s
  begin_shape_index: number;
}

interface ValhallaResponse {
  trip: {
    legs: Array<{ shape: string; maneuvers: ValhallaManeuver[] }>;
    summary: { length: number; time: number; has_toll?: boolean; has_highway?: boolean; has_ferry?: boolean };
  };
}

/**
 * A tradução pt-BR do Valhalla ainda deixa termos em inglês em algumas manobras ("Turn à esquerda toward…", "Bear à direita").
 * Troca esses termos para que o roteiro saia inteiro em português.
 */
const EN_PT: Array<[RegExp, string]> = [
  [/\bMake a (?:left |right )?U-turn\b/g, 'Faça o retorno'],
  [/\bU-turn\b/g, 'retorno'],
  [/\bEnter the roundabout\b/g, 'Entre na rotatória'],
  [/\bExit the roundabout\b/g, 'Saia da rotatória'],
  [/\broundabout\b/g, 'rotatória'],
  [/\bTake the exit\b/g, 'Pegue a saída'],
  [/\bTake the ramp\b/g, 'Pegue a rampa'],
  [/\bTake\b/g, 'Pegue'],
  [/\bTurn\b/g, 'Vire'],
  [/\bBear\b/g, 'Mantenha-se'],
  [/\bKeep\b/g, 'Mantenha-se'],
  [/\bHead\b/g, 'Siga'],
  [/\bMerge\b/g, 'Entre'],
  [/\bslight(?:ly)?\b/g, 'levemente'],
  [/\bsharp\b/g, 'acentuadamente'],
  [/\btowards?\b/g, 'em direção a'],
  [/\bonto\b/g, 'para'],
  [/\bthe exit\b/g, 'a saída'],
  [/\bexit\b/g, 'saída'],
  [/\bthe ramp\b/g, 'a rampa'],
  [/\bto stay on\b/g, 'para continuar em'],
  [/\b(?<!à )left\b/g, 'à esquerda'],
  [/\b(?<!à )right\b/g, 'à direita'],
  [/\bnorth\b/g, 'norte'], [/\bsouth\b/g, 'sul'], [/\beast\b/g, 'leste'], [/\bwest\b/g, 'oeste'],
];

export function ptInstruction(text: string) {
  let t = text.trim();
  for (const [re, pt] of EN_PT) t = t.replace(re, pt);
  return t.replace(/\s{2,}/g, ' ');
}

/** Tipos de manobra de chegada no Valhalla (destino, destino à direita/à esquerda). */
export const ARRIVAL_TYPES = [4, 5, 6];

/** Traçado leve para guardar na revisão: tolerância proporcional à extensão (folha impressa não distingue menos que isso). */
function lightGeometry(shape: LngLat[], distanceM: number): LngLat[] {
  const tolerance = Math.min(25, Math.max(1, distanceM / 20_000));
  let geometry = simplifyLine(shape, tolerance);
  for (let t = tolerance * 2; geometry.length > 4000; t *= 2) geometry = simplifyLine(shape, t);
  return geometry.map(([x, y]) => [Number(x.toFixed(6)), Number(y.toFixed(6))]);
}

/** Rota de carro da partida até o destino, com roteiro em português do Brasil (Google; reserva: Valhalla). */
export async function computeRoute(origin: { label: string; point: LngLat }, destination: { label: string; point: LngLat }, signal?: AbortSignal): Promise<RouteData> {
  const google = await viaGoogle(() => api.post<RouteData>('/maps/route', { origin, destination }), signal);
  if (google) return { ...google, geometry: lightGeometry(google.geometry, google.distanceM) };
  return computeValhalla(origin, destination, signal);
}

async function computeValhalla(origin: { label: string; point: LngLat }, destination: { label: string; point: LngLat }, signal?: AbortSignal): Promise<RouteData> {
  const body = {
    locations: [{ lon: origin.point[0], lat: origin.point[1] }, { lon: destination.point[0], lat: destination.point[1] }],
    costing: 'auto',
    units: 'kilometers',
    directions_options: { language: 'pt-BR', units: 'kilometers' },
  };
  const url = `${VALHALLA_URL}?json=${encodeURIComponent(JSON.stringify(body))}`;
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error('Não foi possível consultar o serviço de rotas. Verifique a conexão e tente novamente.');
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error_code?: number; error?: string } | null;
    if (res.status === 400 && err?.error_code === 442) throw new Error('Nenhum caminho por vias mapeadas liga a partida ao empreendimento. Escolha outra partida.');
    if (res.status === 400 && (err?.error_code === 171 || err?.error_code === 170)) throw new Error('Não há via mapeada perto da partida ou do empreendimento. Ajuste a partida.');
    if (res.status === 400 && err?.error_code === 154) throw new Error('O percurso é longo demais para o serviço de rotas (limite de distância).');
    if (res.status === 429) throw new Error('O serviço de rotas está ocupado. Aguarde alguns segundos e tente de novo.');
    throw new Error(`O serviço de rotas respondeu ${res.status}${err?.error ? `: ${err.error}` : ''}`);
  }
  const data = (await res.json()) as ValhallaResponse;
  const leg = data.trip.legs[0];
  const shape = decodePolyline6(leg.shape);
  const steps: RouteStep[] = leg.maneuvers.map((m) => ({
    instruction: ptInstruction(m.instruction),
    streets: m.street_names ?? m.begin_street_names ?? [],
    distanceM: Math.round(m.length * 1000),
    durationS: Math.round(m.time),
    point: shape[Math.min(m.begin_shape_index, shape.length - 1)],
    type: m.type,
  }));
  const distanceM = Math.round(data.trip.summary.length * 1000);
  return {
    origin: { label: origin.label, point: origin.point },
    destination: { label: destination.label, point: destination.point },
    distanceM,
    durationS: Math.round(data.trip.summary.time),
    geometry: lightGeometry(shape, distanceM),
    steps,
    hasToll: !!data.trip.summary.has_toll,
    hasFerry: !!data.trip.summary.has_ferry,
    hasHighway: !!data.trip.summary.has_highway,
    provider: ROUTE_PROVIDER,
    computedAt: new Date().toISOString(),
  };
}

/** Trecho final sem via mapeada: distância (m) entre o fim do traçado e o ponto do empreendimento. */
export function lastMileM(route: RouteData) {
  return segment(route.geometry[route.geometry.length - 1], route.destination.point).distanceM;
}

/** "1 h 25 min", "12 min". */
export function formatDuration(s: number) {
  const min = Math.max(1, Math.round(s / 60));
  const h = Math.floor(min / 60);
  return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
}

/** "850 m", "12,4 km". */
export function formatDistance(m: number) {
  if (m < 1000) return `${Math.round(m / 10) * 10 || Math.round(m)} m`;
  return `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: m < 100_000 ? 1 : 0 })} km`;
}

/** Vias principais do percurso: as de maior extensão somada (para o resumo). */
export function mainRoads(route: RouteData, max = 4) {
  const total = new Map<string, number>();
  for (const s of route.steps) for (const name of s.streets) total.set(name, (total.get(name) ?? 0) + s.distanceM);
  return [...total.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).filter(([, m]) => m > 0).map(([name, m]) => ({ name, distanceM: m }));
}
