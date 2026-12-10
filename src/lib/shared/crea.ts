/**
 * Registro profissional no CREA (engenheiro / responsável técnico).
 * Guardado como número + UF do conselho regional; nos documentos sai como "CREA-SP 5061234567".
 * Aceita o número nacional (RNP, 10 dígitos) e os formatos regionais antigos (ex.: 123456/D).
 */
export const CREA_NUMBER_RULE = /^[0-9][0-9A-Za-z./-]{2,19}$/;
export const CREA_NUMBER_MESSAGE = 'Número do CREA inválido (use só números, podendo ter / . - e letra, ex.: 5061234567 ou 123456/D)';

/** Roles que precisam ter CREA cadastrado. */
export const CREA_REQUIRED_ROLES = ['ENGINEER'] as const;

export function creaRequiredFor(role: string): boolean {
  return (CREA_REQUIRED_ROLES as readonly string[]).includes(role);
}

/** Normaliza o número: sem espaços e com letras maiúsculas. */
export function normalizeCreaNumber(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

/** "CREA-SP 5061234567"; sem número → null. */
export function formatCrea(number: string | null | undefined, state: string | null | undefined): string | null {
  if (!number) return null;
  return state ? `CREA-${state.toUpperCase()} ${number}` : `CREA ${number}`;
}
