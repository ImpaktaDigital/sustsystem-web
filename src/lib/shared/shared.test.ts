import { describe, expect, it } from 'vitest';
import { isValidCnpj, isValidCpf, formatDocument, utmZoneFor, permissionsFor, deadlineStage, daysBetween, dueText } from './index';

describe('documentos', () => {
  it('valida CPF', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCpf('111.111.111-11')).toBe(false);
  });

  it('valida CNPJ', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-80')).toBe(false);
    expect(isValidCnpj('00000000000000')).toBe(false);
  });

  it('formata documentos', () => {
    expect(formatDocument('52998224725')).toBe('529.982.247-25');
    expect(formatDocument('11222333000181')).toBe('11.222.333/0001-81');
  });
});

describe('zona UTM', () => {
  it('São Paulo → 23S / EPSG:31983', () => {
    expect(utmZoneFor(-46.63, -23.55)).toMatchObject({ zone: 23, hemisphere: 'S', epsg: 31983 });
  });
  it('Porto Alegre → 22S / EPSG:31982', () => {
    expect(utmZoneFor(-51.23, -30.03)).toMatchObject({ zone: 22, hemisphere: 'S', epsg: 31982 });
  });
  it('Boa Vista (hemisfério norte) → 20N / EPSG:31974', () => {
    expect(utmZoneFor(-60.67, 2.82)).toMatchObject({ zone: 20, hemisphere: 'N', epsg: 31974 });
  });
});

describe('permissões', () => {
  it('cliente não tem permissões internas por padrão', () => {
    expect(permissionsFor('CLIENT')).toHaveLength(0);
  });
});

describe('prazos e notificações', () => {
  it('estágio do prazo conforme a antecedência', () => {
    expect(deadlineStage('2026-12-20', '2026-12-01', 7)).toBeNull();
    expect(deadlineStage('2026-12-08', '2026-12-01', 7)).toBe('upcoming');
    expect(deadlineStage('2026-12-01', '2026-12-01', 7)).toBe('today');
    expect(deadlineStage('2026-11-30', '2026-12-01', 7)).toBe('overdue');
  });

  it('dias entre datas atravessam meses e anos', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2027-03-01', '2027-02-27')).toBe(-2);
  });

  it('texto do vencimento', () => {
    expect(dueText('2026-12-01', '2026-12-01')).toBe('vence hoje');
    expect(dueText('2026-12-02', '2026-12-01')).toBe('vence amanhã');
    expect(dueText('2026-12-11', '2026-12-01')).toBe('vence em 10 dias');
    expect(dueText('2026-11-30', '2026-12-01')).toBe('venceu ontem');
    expect(dueText('2026-11-21', '2026-12-01')).toBe('venceu há 10 dias');
  });

  it('todo perfil da equipe cria tarefas; só gestão vê as de todos', () => {
    for (const role of ['ADMIN', 'MANAGER', 'ENGINEER', 'FIELD_TECH'] as const) expect(permissionsFor(role)).toContain('tasks.write');
    expect(permissionsFor('MANAGER')).toContain('tasks.manage');
    expect(permissionsFor('ENGINEER')).not.toContain('tasks.manage');
  });
});
