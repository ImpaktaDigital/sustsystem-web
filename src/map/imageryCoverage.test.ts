import { afterEach, describe, expect, it, vi } from 'vitest';
import { satelliteCoverage, tileZoomFor } from './imageryCoverage';

// Ponto rural no CE onde a Esri tem foto até o bloco 17 e devolve "Map data not yet available" a partir do 18
const box = (d: number): [number, number, number, number] => [-39.5 - d, -5.5 - d, -39.5 + d, -5.5 + d];

afterEach(() => vi.unstubAllGlobals());

describe('cobertura do satélite', () => {
  it('converte o zoom do mapa no zoom dos blocos de 256 px, limitado a 19', () => {
    expect(tileZoomFor(17)).toBe(18);
    expect(tileZoomFor(22)).toBe(19);
  });

  it('mede a fração de blocos com foto e limita a janela a 32×32', async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => ({ valid: true, data: url.includes('/18/') ? [0, 0, 0, 1] : [1, 1] }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await satelliteCoverage(box(0.001), 17)).toBe(0.25);
    expect(await satelliteCoverage(box(0.5), 16)).toBe(1);
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/17\/\d+\/\d+\/32\/32$/);
    expect(await satelliteCoverage(box(1), 8)).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sem rede devolve null (mantém o satélite)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await satelliteCoverage(box(0.0005), 18.6)).toBeNull();
  });
});
