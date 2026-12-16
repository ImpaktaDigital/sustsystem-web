import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
const post = vi.fn();
vi.mock('../api/client', () => {
  class ApiError extends Error {
    constructor(public status: number, message: string) { super(message); }
  }
  return { api: { get: (...a: unknown[]) => get(...a), post: (...a: unknown[]) => post(...a) }, ApiError };
});

const { ApiError } = await import('../api/client');
const routing = await import('./routing');

const photon = { features: [{ geometry: { coordinates: [-46.63, -23.55] }, properties: { name: 'Praça da Sé', city: 'São Paulo', state: 'São Paulo' } }] };

describe('busca e rota: Google pela API, com reserva no serviço livre', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    routing.resetGoogleState();
    get.mockReset(); post.mockReset(); fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('usa as sugestões do Google e só obtém as coordenadas ao escolher, na mesma sessão', async () => {
    get.mockResolvedValueOnce([{ placeId: 'ChIJ123456789', label: 'Praça da Sé', detail: 'São Paulo - SP' }]);
    const opts = await routing.searchPlaces('praça da sé', [-46.6, -23.5]);
    expect(opts).toEqual([{ label: 'Praça da Sé', detail: 'São Paulo - SP', placeId: 'ChIJ123456789' }]);
    expect(fetchMock).not.toHaveBeenCalled();
    const session = get.mock.calls[0][1].session;
    expect(get.mock.calls[0][1]).toMatchObject({ q: 'praça da sé', lat: -23.5, lng: -46.6 });

    get.mockResolvedValueOnce({ label: 'Praça da Sé - Sé, São Paulo - SP', point: [-46.634, -23.55] });
    expect(await routing.resolvePlace(opts[0])).toEqual({ label: 'Praça da Sé - Sé, São Paulo - SP', point: [-46.634, -23.55] });
    expect(get.mock.calls[1]).toEqual(['/maps/places/ChIJ123456789', { session }]);
  });

  it('sem chave no servidor (503) usa o Photon e não insiste no Google', async () => {
    get.mockRejectedValue(new ApiError(503, 'Google Maps não configurado'));
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(photon)));
    const a = await routing.searchPlaces('praça da sé', null);
    expect(a[0]).toMatchObject({ label: 'Praça da Sé', point: [-46.63, -23.55] });
    await routing.searchPlaces('praça da sé 2', null);
    expect(get).toHaveBeenCalledTimes(1);
    expect(await routing.resolvePlace(a[0])).toEqual({ label: 'Praça da Sé — São Paulo/SP', point: [-46.63, -23.55] });
  });

  it('com Google e Photon fora do ar, avisa em vez de ficar em silêncio', async () => {
    get.mockRejectedValue(new ApiError(502, 'Google Maps respondeu 500'));
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(routing.searchPlaces('praça da sé', null)).rejects.toThrow(/não respondeu/);
  });

  it('rota pelo Google: simplifica o traçado e mantém o roteiro', async () => {
    const geometry = Array.from({ length: 50 }, (_, i) => [-46.6 + i * 0.0001, -23.5] as [number, number]);
    post.mockResolvedValueOnce({ origin: { label: 'A', point: geometry[0] }, destination: { label: 'B', point: geometry[49] }, distanceM: 500, durationS: 60, geometry,
      steps: [{ instruction: 'Siga.', streets: [], distanceM: 500, durationS: 60, point: geometry[0], type: 2 }], hasToll: false, hasFerry: false, hasHighway: false,
      provider: 'Google Maps Platform (Routes API)', computedAt: '2026-12-16T12:00:00Z' });
    const r = await routing.computeRoute({ label: 'A', point: geometry[0] }, { label: 'B', point: geometry[49] });
    expect(r.geometry.length).toBe(2); // reta: só as pontas
    expect(routing.isGoogleRoute(r)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rota cai no Valhalla quando o Google falha', async () => {
    post.mockRejectedValueOnce(new ApiError(502, 'falhou'));
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ trip: { summary: { length: 0.5, time: 60 }, legs: [{ shape: '_ibE_ibE_ibE_ibE', maneuvers: [{ instruction: 'Siga.', length: 0.5, time: 60, begin_shape_index: 0, type: 1 }] }] } })));
    const r = await routing.computeRoute({ label: 'A', point: [0, 0] }, { label: 'B', point: [1, 1] });
    expect(r.provider).toBe(routing.ROUTE_PROVIDER);
    expect(routing.isGoogleRoute(r)).toBe(false);
  });
});

describe('diagnóstico do Google', () => {
  it('guarda o motivo da recusa e o mostra quando a reserva também falha', async () => {
    routing.resetGoogleState();
    get.mockReset();
    get.mockRejectedValue(new ApiError(502, 'Google Maps recusou a consulta: a API não está ativada no projeto do Google Cloud'));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(routing.searchPlaces('prefeitura de crateús', null)).rejects.toThrow(/não está ativada/);
    expect(routing.googleIssue()).toMatch(/não está ativada/);
    vi.unstubAllGlobals();
  });
});
