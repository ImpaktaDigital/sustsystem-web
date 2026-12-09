/**
 * Regras do push instantâneo (Fase 8F), compartilhadas entre API e Web.
 *
 * 1. Instantâneo: todo aviso novo vai para todos os aparelhos e navegadores do destinatário no mesmo instante.
 * 2. Quem fez a ação não é avisado; categoria silenciada não gera aviso nem push.
 * 3. Silêncio noturno (padrão 22h–7h, hora de Brasília, ajustável por usuário): só CRÍTICO toca; os demais ficam
 *    segurados e saem ao fim do período, agrupados.
 * 4. Agrupamento: mais de PUSH_SUMMARY_THRESHOLD avisos de uma vez para a mesma pessoa viram um só push de resumo.
 * 5. Atualização no lugar: avisos da mesma origem (ex.: a mesma tarefa) substituem o push anterior na bandeja.
 * 6. Lido ou resolvido antes do envio não é enviado; fila com mais de PUSH_EXPIRE_HOURS expira (fica só na central).
 * 7. Falha temporária tenta de novo (até PUSH_MAX_ATTEMPTS); aparelho que o serviço recusa é removido.
 * 8. Crítico não lido em PUSH_CRITICAL_REMINDER_HOURS recebe um único lembrete (fora do silêncio noturno).
 */
import type { NotificationSeverity } from './notifications';

export const PUSH_SUMMARY_THRESHOLD = 3;
export const PUSH_MAX_ATTEMPTS = 3;
export const PUSH_EXPIRE_HOURS = 24;
export const PUSH_CRITICAL_REMINDER_HOURS = 4;
export const PUSH_QUIET_DEFAULT = { start: 22, end: 7 } as const;

/** Canais do Android: urgentes tocam com prioridade alta; os demais, discretos. */
export type PushChannel = 'urgentes' | 'avisos';

export const PUSH_CHANNEL_LABELS: Record<PushChannel, string> = {
  urgentes: 'Urgentes (prazos vencendo e críticos)',
  avisos: 'Avisos (tarefas, revisões e andamento)',
};

export function pushChannel(severity: NotificationSeverity): PushChannel {
  return severity === 'INFO' ? 'avisos' : 'urgentes';
}

/** Hora cheia (0–23) em Brasília. */
export function brasiliaHour(at: Date = new Date()): number {
  return Number(at.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }));
}

/** A hora está no intervalo [start, end), que pode atravessar a meia-noite. start = end desliga. */
export function inQuietHours(hour: number, start: number, end: number): boolean {
  if (start === end) return false;
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

export interface QuietSettings {
  quietHours: boolean;
  quietStart: number;
  quietEnd: number;
}

/** Envia agora ou segura até o fim do silêncio noturno. */
export function pushDecision(severity: NotificationSeverity, hour: number, prefs: QuietSettings): 'send' | 'hold' {
  if (severity === 'CRITICAL') return 'send';
  return prefs.quietHours && inQuietHours(hour, prefs.quietStart, prefs.quietEnd) ? 'hold' : 'send';
}

/** "Faixa das 22h às 7h". */
export function quietLabel(start: number, end: number): string {
  return `das ${start}h às ${end}h`;
}
