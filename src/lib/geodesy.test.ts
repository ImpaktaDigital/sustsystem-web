import { describe, expect, it } from 'vitest';
import { edgesOf, polygonMetrics, segment, type LngLat } from './geodesy';

// ~100 m × ~50 m perto de Brasília
const ring: LngLat[] = [[-47.9, -15.8], [-47.899067, -15.8], [-47.899067, -15.799548], [-47.9, -15.799548]];

describe('edgesOf', () => {
  it('mede cada lado e inclui o fechamento no polígono', () => {
    const edges = edgesOf(ring, true);
    expect(edges.map((e) => [e.from, e.to])).toEqual([[0, 1], [1, 2], [2, 3], [3, 0]]);
    expect(edges.reduce((s, e) => s + e.lengthM, 0)).toBeCloseTo(polygonMetrics(ring).perimeterM, 6);
    edges.forEach((e) => expect(e.lengthM).toBeCloseTo(segment(ring[e.from], ring[e.to]).distanceM, 9));
  });

  it('linha aberta não fecha; ponto médio equidistante', () => {
    expect(edgesOf(ring.slice(0, 3), false)).toHaveLength(2);
    expect(edgesOf(ring.slice(0, 1), true)).toHaveLength(0);
    const [e] = edgesOf(ring, true);
    expect(segment(ring[0], e.mid).distanceM).toBeCloseTo(e.lengthM / 2, 4);
    expect(segment(e.mid, ring[1]).distanceM).toBeCloseTo(e.lengthM / 2, 4);
  });
});
