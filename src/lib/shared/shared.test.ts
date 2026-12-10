import { describe, expect, it } from 'vitest';
import { isValidCnpj, isValidCpf, formatDocument, utmZoneFor, permissionsFor, deadlineStage, daysBetween, dueText, splitAmount, sumMoney, installmentSchedule, inQuietHours, pushDecision, pushChannel, brasiliaHour, formatCrea, normalizeCreaNumber, creaRequiredFor, CREA_NUMBER_RULE } from './index';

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

  it('todo perfil da equipe cria tarefas; gestão conduz as de todos; só o administrador vê todas', () => {
    for (const role of ['ADMIN', 'MANAGER', 'ENGINEER', 'FIELD_TECH'] as const) expect(permissionsFor(role)).toContain('tasks.write');
    expect(permissionsFor('MANAGER')).toContain('tasks.manage');
    expect(permissionsFor('ENGINEER')).not.toContain('tasks.manage');
    expect(permissionsFor('ADMIN')).toContain('tasks.read_all');
    for (const role of ['MANAGER', 'ENGINEER', 'FIELD_TECH', 'CLIENT'] as const) expect(permissionsFor(role)).not.toContain('tasks.read_all');
  });
});

describe('financeiro', () => {
  it('divide o total em parcelas com centavos exatos', () => {
    expect(splitAmount(100, 3)).toEqual([33.34, 33.33, 33.33]);
    expect(sumMoney(splitAmount(1234.56, 7))).toBe(1234.56);
    expect(splitAmount(0.05, 3)).toEqual([0.02, 0.02, 0.01]);
    expect(splitAmount(10, 0)).toEqual([]);
  });

  it('vencimentos mensais mantêm o dia (ajustado ao fim do mês)', () => {
    expect(installmentSchedule('2026-01-31', 4)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(installmentSchedule('2026-12-10', 3, 2)).toEqual(['2026-12-10', '2027-02-10', '2027-04-10']);
  });

  it('soma sem erro de ponto flutuante', () => {
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
    expect(sumMoney(['10.10', 5.05])).toBe(15.15);
  });

  it('financeiro é exclusivo do administrador por padrão', () => {
    expect(permissionsFor('ADMIN')).toEqual(expect.arrayContaining(['finance.read', 'finance.write']));
    for (const role of ['MANAGER', 'ENGINEER', 'FIELD_TECH', 'CLIENT'] as const) expect(permissionsFor(role)).not.toContain('finance.read');
  });
});

describe('push', () => {
  const prefs = { quietHours: true, quietStart: 22, quietEnd: 7 };
  it('silêncio noturno atravessa a meia-noite', () => {
    expect([21, 22, 23, 0, 6, 7].map((h) => inQuietHours(h, 22, 7))).toEqual([false, true, true, true, true, false]);
    expect([12, 13, 14].map((h) => inQuietHours(h, 12, 14))).toEqual([true, true, false]);
    expect(inQuietHours(3, 5, 5)).toBe(false);
  });
  it('crítico sempre toca; os demais esperam o fim do silêncio', () => {
    expect(pushDecision('CRITICAL', 2, prefs)).toBe('send');
    expect(pushDecision('WARNING', 2, prefs)).toBe('hold');
    expect(pushDecision('INFO', 23, prefs)).toBe('hold');
    expect(pushDecision('INFO', 9, prefs)).toBe('send');
    expect(pushDecision('INFO', 23, { ...prefs, quietHours: false })).toBe('send');
  });
  it('canal pela severidade e hora de Brasília', () => {
    expect(pushChannel('INFO')).toBe('avisos');
    expect(pushChannel('WARNING')).toBe('urgentes');
    expect(brasiliaHour(new Date('2026-12-10T02:30:00Z'))).toBe(23);
  });
});

describe('CREA', () => {
  it('formata número e UF como sai nos documentos', () => {
    expect(formatCrea('5061234567', 'sp')).toBe('CREA-SP 5061234567');
    expect(formatCrea('123456/D', null)).toBe('CREA 123456/D');
    expect(formatCrea(null, 'SP')).toBeNull();
  });
  it('normaliza e valida o número', () => {
    expect(normalizeCreaNumber(' 123 456/d ')).toBe('123456/D');
    expect(CREA_NUMBER_RULE.test('5061234567')).toBe(true);
    expect(CREA_NUMBER_RULE.test('123456/D')).toBe(true);
    expect(CREA_NUMBER_RULE.test('abc')).toBe(false);
    expect(CREA_NUMBER_RULE.test('12')).toBe(false);
  });
  it('é obrigatório só para engenheiro / responsável técnico', () => {
    expect(creaRequiredFor('ENGINEER')).toBe(true);
    expect(creaRequiredFor('MANAGER')).toBe(false);
  });
});
