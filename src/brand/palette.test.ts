import { describe, expect, it } from 'vitest';
import { contrast, isHex, shadesOf, tonesOf } from './palette';

// Extremos e cores comuns de marcas, incluindo as que costumam ficar ilegíveis
const COLORS = ['#ffffff', '#000000', '#ffff00', '#f2a900', '#00ff00', '#00ffff', '#ff00ff', '#ff0000', '#0f4c81', '#1d5c3f', '#808080', '#f8f8f8', '#ff6b00', '#7c3aed'];

describe('cores da identidade visual', () => {
  it.each(COLORS)('%s gera tons legíveis', (color) => {
    const t = tonesOf(color);
    for (const c of [t.solid, t.hover, t.on, t.text, t.soft, t.deep, ...shadesOf(color)]) expect(isHex(c)).toBe(true);
    expect(contrast(t.text, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.text, t.soft)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.on, t.solid)).toBeGreaterThanOrEqual(3);
    expect(contrast(t.on, t.hover)).toBeGreaterThanOrEqual(3);
    expect(contrast('#ffffff', t.plate)).toBeGreaterThanOrEqual(3);
    expect(contrast('#ffffff', t.deep)).toBeGreaterThanOrEqual(7);
    expect(contrast(t.solid, '#ffffff')).toBeGreaterThanOrEqual(1.25);
  });

  it('mantém a cor exata da marca quando ela já é visível', () => {
    expect(tonesOf('#F2A900')).toMatchObject({ solid: '#f2a900', adjusted: false });
    expect(shadesOf('#0f4c81')[7]).toBe('#0f4c81');
    expect(tonesOf('#ffd400').adjusted).toBe(false);
    expect(tonesOf('#ffffff').adjusted).toBe(true);
  });
});
