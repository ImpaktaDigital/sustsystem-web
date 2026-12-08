/** Financeiro (Fase 8C): naturezas, parcelamento e rótulos compartilhados entre API e Web. */
import { addMonths } from './licensing';

export const FINANCE_FLOWS = ['RECEIVABLE', 'PAYABLE', 'CLIENT_FEE'] as const;
export type FinanceFlow = (typeof FINANCE_FLOWS)[number];

export const FINANCE_FLOW_LABELS: Record<FinanceFlow, string> = {
  RECEIVABLE: 'A receber',
  PAYABLE: 'A pagar',
  CLIENT_FEE: 'Taxas e guias do cliente',
};

/** Explicação curta de cada natureza (formulários). */
export const FINANCE_FLOW_HINTS: Record<FinanceFlow, string> = {
  RECEIVABLE: 'O cliente paga ao escritório (honorários, reembolsos). Entra no fluxo de caixa.',
  PAYABLE: 'O escritório paga (taxas que adianta, fornecedores, despesas). Entra no fluxo de caixa.',
  CLIENT_FEE: 'O cliente paga direto ao órgão ou a terceiros (guias, taxas, parcelamentos). Só acompanhamento: não entra no caixa.',
};

export const INSTALLMENT_STATUSES = ['OPEN', 'PAID', 'CANCELLED'] as const;
export type InstallmentStatus = (typeof INSTALLMENT_STATUSES)[number];

export const INSTALLMENT_STATUS_LABELS: Record<InstallmentStatus, string> = {
  OPEN: 'Em aberto',
  PAID: 'Paga',
  CANCELLED: 'Cancelada',
};

export const PAYMENT_METHODS = ['PIX', 'BOLETO', 'TRANSFER', 'CARD', 'CASH', 'CHECK', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  PIX: 'Pix',
  BOLETO: 'Boleto / guia',
  TRANSFER: 'Transferência',
  CARD: 'Cartão',
  CASH: 'Dinheiro',
  CHECK: 'Cheque',
  OTHER: 'Outro',
};

/** Máximo de parcelas por lançamento (parcelamentos de órgãos chegam a 60). */
export const MAX_INSTALLMENTS = 120;

/** Divide o total em `n` parcelas em centavos exatos; a diferença de arredondamento vai para as primeiras. */
export function splitAmount(total: number, n: number): number[] {
  const cents = Math.round(total * 100);
  if (n < 1 || cents <= 0) return [];
  const base = Math.floor(cents / n);
  const rest = cents - base * n;
  return Array.from({ length: n }, (_, i) => (base + (i < rest ? 1 : 0)) / 100);
}

/** Vencimentos mensais (ou a cada `intervalMonths`) a partir do primeiro, mantendo o dia (ajustado ao fim do mês). */
export function installmentSchedule(firstDue: string, n: number, intervalMonths = 1): string[] {
  return Array.from({ length: n }, (_, i) => (i === 0 ? firstDue.slice(0, 10) : addMonths(firstDue, i * intervalMonths)));
}

/** Soma em centavos (evita erro de ponto flutuante). */
export const sumMoney = (values: Array<number | string>) => Math.round(values.reduce<number>((s, v) => s + Math.round(Number(v) * 100), 0)) / 100;

export const formatMoney = (value: number | string | null | undefined) =>
  value === null || value === undefined ? '—' : Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
