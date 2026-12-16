import { describe, expect, it } from 'vitest';
import type { RouteData } from '../api/types';
import { decodePolyline6, formatDistance, formatDuration, lastMileM, mainRoads, parseCoordinates, placeLabel, simplifyLine } from './routing';
import { stepSentence } from '../plants/buildRouteReport';
import { memorialAreas, perimeterText } from '../plants/buildMemorial';
import type { LngLat } from './geodesy';

/** Codificador de referência (polyline com 6 casas), para testar a decodificação. */
function encode(points: LngLat[]) {
  let out = '';
  let plat = 0, plng = 0;
  const enc = (v: number) => {
    let x = v < 0 ? ~(v << 1) : v << 1;
    while (x >= 0x20) { out += String.fromCharCode((0x20 | (x & 0x1f)) + 63); x >>= 5; }
    out += String.fromCharCode(x + 63);
  };
  for (const [lng, lat] of points) {
    const la = Math.round(lat * 1e6), ln = Math.round(lng * 1e6);
    enc(la - plat); enc(ln - plng);
    plat = la; plng = ln;
  }
  return out;
}

const route = (over: Partial<RouteData> = {}): RouteData => ({
  origin: { label: 'Praça A', point: [-38.53, -3.73] },
  destination: { label: 'Empreendimento', point: [-38.5, -3.7] },
  distanceM: 5200, durationS: 600,
  geometry: [[-38.53, -3.73], [-38.52, -3.72], [-38.5, -3.7]],
  steps: [
    { instruction: 'Dirija para norte em Rua Solon Pinheiro.', streets: ['Rua Solon Pinheiro'], distanceM: 1200, durationS: 120, point: [-38.53, -3.73], type: 2 },
    { instruction: 'Vire à direita para BR-116.', streets: ['BR-116'], distanceM: 4000, durationS: 480, point: [-38.52, -3.72], type: 10 },
    { instruction: 'Você chegou ao seu destino.', streets: [], distanceM: 0, durationS: 0, point: [-38.5, -3.7], type: 4 },
  ],
  hasToll: false, hasFerry: false, hasHighway: true, provider: 'Valhalla', computedAt: '2026-12-16T12:00:00Z',
  ...over,
});

describe('serviço de rotas', () => {
  it('decodifica o traçado (polyline 6)', () => {
    const pts: LngLat[] = [[-38.526712, -3.731901], [-38.52601, -3.7301], [-38.6, -3.8]];
    const out = decodePolyline6(encode(pts));
    expect(out).toHaveLength(3);
    out.forEach((p, i) => { expect(p[0]).toBeCloseTo(pts[i][0], 6); expect(p[1]).toBeCloseTo(pts[i][1], 6); });
  });

  it('simplifica mantendo pontas e curvas', () => {
    const line: LngLat[] = Array.from({ length: 50 }, (_, i) => [-38.5 + i * 0.0001, -3.7] as LngLat);
    line.push([-38.495, -3.69]);
    const s = simplifyLine(line, 1);
    expect(s[0]).toEqual(line[0]);
    expect(s[s.length - 1]).toEqual(line[line.length - 1]);
    expect(s.length).toBeLessThanOrEqual(4);
  });

  it('aceita coordenadas digitadas (lat, long)', () => {
    expect(parseCoordinates('-3.7319, -38.5267')).toEqual([-38.5267, -3.7319]);
    expect(parseCoordinates('-3,7319; -38,5267')).toEqual([-38.5267, -3.7319]);
    expect(parseCoordinates('Rua A, 10')).toBeNull();
    expect(parseCoordinates('95, 10')).toBeNull();
  });

  it('monta o rótulo do endereço com a UF', () => {
    expect(placeLabel({ name: 'Avenida Duque de Caxias', street: 'Avenida Duque de Caxias', district: 'Centro', city: 'Fortaleza', state: 'Ceará', postcode: '60035-190' }))
      .toEqual({ label: 'Avenida Duque de Caxias', detail: 'Centro — Fortaleza/CE — 60035-190' });
    expect(placeLabel({ name: 'Mercado Central', street: 'Rua Alberto Nepomuceno', housenumber: '199', city: 'Fortaleza', state: 'Ceará' }).label)
      .toBe('Mercado Central — Rua Alberto Nepomuceno, 199');
  });

  it('formata distância, tempo e vias principais', () => {
    expect(formatDistance(843)).toBe('840 m');
    expect(formatDistance(12_430)).toBe('12,4 km');
    expect(formatDuration(600)).toBe('10 min');
    expect(formatDuration(5100)).toBe('1 h 25 min');
    expect(mainRoads(route())[0]).toEqual({ name: 'BR-116', distanceM: 4000 });
  });

  it('frases do roteiro guiado e trecho final sem via', () => {
    expect(stepSentence(route(), 0, 'Fazenda X')).toBe('Dirija para norte em Rua Solon Pinheiro. Percorra 1,2 km.');
    expect(stepSentence(route(), 2, 'Fazenda X')).toBe('Chegada ao empreendimento Fazenda X.');
    const far = route({ geometry: [[-38.53, -3.73], [-38.51, -3.7]] });
    expect(lastMileM(far)).toBeGreaterThan(1000);
    expect(stepSentence(far, 2, 'Fazenda X')).toContain('deve ser confirmado em campo');
  });
});

describe('memorial descritivo', () => {
  const square: LngLat[] = [[-47.06, -22.9], [-47.059, -22.9], [-47.059, -22.901], [-47.06, -22.901]];
  it('descreve o perímetro do vértice inicial de volta a ele', () => {
    const t = perimeterText(square, ['V1', 'V2', 'V3', 'V4'], 23, 'S');
    expect(t.startsWith('Inicia-se a descrição deste perímetro no vértice V1, de coordenadas N ')).toBe(true);
    expect(t).toContain('até o vértice V2, de coordenadas N');
    expect(t).toContain('azimute de 90°');
    expect(t.endsWith('até o vértice V1, ponto inicial da descrição deste perímetro.')).toBe(true);
    expect(t.match(/deste, segue/g)).toHaveLength(4);
  });

  it('usa as áreas com quadro de vértices e os prefixos da planta', () => {
    const a = (name: string, vertexTable: boolean, sortOrder: number) => ({ name, vertexTable, sortOrder }) as never;
    expect(memorialAreas({ areas: [a('A', true, 0), a('B', false, 1)] }).map((x) => [x.area.name, x.prefix])).toEqual([['A', 'V']]);
    expect(memorialAreas({ areas: [a('A', true, 0), a('B', true, 1)] }).map((x) => x.prefix)).toEqual(['A', 'B']);
    expect(memorialAreas({ areas: [a('A', false, 0)] }).map((x) => x.prefix)).toEqual(['V']);
  });
});

describe('roteiro em português', () => {
  it('traduz termos que o Valhalla deixa em inglês', async () => {
    const { ptInstruction } = await import('./routing');
    expect(ptInstruction('Turn à esquerda toward Prefeitura/Gabinete.')).toBe('Vire à esquerda em direção a Prefeitura/Gabinete.');
    expect(ptInstruction('Bear à direita toward Zona Leste/Rodoviária do Tietê.')).toBe('Mantenha-se à direita em direção a Zona Leste/Rodoviária do Tietê.');
    expect(ptInstruction('Make a left U-turn onto Rua A.')).toBe('Faça o retorno para Rua A.');
    expect(ptInstruction('Vire à direita para Praça da Sé.')).toBe('Vire à direita para Praça da Sé.');
    expect(ptInstruction('Turn right onto BR-116.')).toBe('Vire à direita para BR-116.');
  });
});
