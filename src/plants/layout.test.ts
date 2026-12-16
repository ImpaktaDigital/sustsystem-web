import { describe, expect, it } from 'vitest';
import type { LngLat } from '../lib/geodesy';
import { autoBasemap, maxExtentMeters } from './layout';

// ~1 m em longitude perto de -23° de latitude
const lngPerM = 1 / (111_320 * Math.cos((-23.45 * Math.PI) / 180));
const line = (m: number): LngLat[] => [[-46.5, -23.45], [-46.5 + m * lngPerM, -23.45]];

describe('fundo automático da planta', () => {
  it('usa mapa até 999 m de extensão', () => {
    expect(autoBasemap(line(250))).toBe('streets');
    expect(autoBasemap(line(999))).toBe('streets');
    expect(autoBasemap([[-46.5, -23.45]])).toBe('streets');
    expect(autoBasemap([])).toBe('streets');
  });

  it('usa satélite a partir de 1 km', () => {
    expect(maxExtentMeters(line(1000))).toBeCloseTo(1000, 0);
    expect(autoBasemap(line(1000))).toBe('satellite');
    expect(autoBasemap(line(5000))).toBe('satellite');
  });
});

describe('enquadramento', () => {
  it('passo de escala anda pela lista padrão', async () => {
    const { stepScale } = await import('./layout');
    expect(stepScale(2000, 1)).toBe(2500);
    expect(stepScale(2000, -1)).toBe(1500);
    const { snapScale } = await import('./layout');
    expect(snapScale(2000)).toBe(2000);
    expect(snapScale(2200)).toBe(2000);
    expect(snapScale(2300)).toBe(2500);
    expect(snapScale(9_000_000)).toBe(2000000);
    expect(snapScale(10)).toBe(100);
    expect(stepScale(2200, 1)).toBe(2500);
    expect(stepScale(2200, -1)).toBe(2000);
    expect(stepScale(100, -1)).toBe(100);
  });

  it('ocupação da moldura e se o projeto cabe', async () => {
    const { frameFit, frameOf, autoLayout } = await import('./layout');
    const pts = line(400);
    const auto = autoLayout('DELIMITATION', pts)!;
    const fit = frameFit(auto.sheet, auto.scaleDenominator, auto.center, pts);
    expect(fit.fits).toBe(true);
    // 400 m numa moldura de A3: largura do mapa em metros = largura (mm) × escala / 1000
    const mapM = (frameOf(auto.sheet).map.w * auto.scaleDenominator) / 1000;
    expect(fit.widthPct).toBeCloseTo((400 / mapM) * 100, 0);
    expect(frameFit(auto.sheet, 200, auto.center, pts).fits).toBe(false);
  });

  it('percurso usa A4 até 6 km e A3 acima', async () => {
    const { autoLayout } = await import('./layout');
    expect(autoLayout('ROUTE', line(3000))!.sheet).toBe('A4');
    expect(autoLayout('ROUTE', line(9000))!.sheet).toBe('A3');
  });
});
