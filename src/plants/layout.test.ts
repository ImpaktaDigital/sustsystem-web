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
