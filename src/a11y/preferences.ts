import { useSyncExternalStore } from 'react';
import { ensureVLibras } from './vlibras';

/**
 * Preferências de acessibilidade do navegador (valem em todas as telas, inclusive login).
 * O tema claro/escuro fica com o MantineProvider (chave própria); aqui ficam os demais ajustes.
 * São aplicadas como atributos no <html> — o CSS (styles.css, seção Acessibilidade) faz o resto.
 * index.html aplica a mesma leitura antes da página aparecer, para não piscar.
 */
export interface A11yPrefs {
  /** Escala do texto: 1 = 100%. */
  fontScale: number;
  highContrast: boolean;
  underlineLinks: boolean;
  reduceMotion: boolean;
  /** Tradutor de Libras (VLibras, governo federal). */
  vlibras: boolean;
}

export const FONT_SCALES = [0.875, 1, 1.125, 1.25, 1.375, 1.5] as const;
export const DEFAULT_PREFS: A11yPrefs = { fontScale: 1, highContrast: false, underlineLinks: false, reduceMotion: false, vlibras: true };
export const A11Y_STORAGE_KEY = 'sustsystem.a11y';

function read(): A11yPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(A11Y_STORAGE_KEY) ?? '{}') as Partial<A11yPrefs>;
    const fontScale = (FONT_SCALES as readonly number[]).includes(raw.fontScale ?? NaN) ? raw.fontScale! : DEFAULT_PREFS.fontScale;
    return {
      fontScale,
      highContrast: raw.highContrast === true,
      underlineLinks: raw.underlineLinks === true,
      reduceMotion: raw.reduceMotion === true,
      vlibras: raw.vlibras !== false,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

/** Reflete as preferências no <html> (atributos lidos pelo CSS) e no tamanho base do texto. */
export function applyPrefs(p: A11yPrefs, root: HTMLElement = document.documentElement) {
  root.style.fontSize = p.fontScale === 1 ? '' : `${p.fontScale * 100}%`;
  root.toggleAttribute('data-high-contrast', p.highContrast);
  root.toggleAttribute('data-underline-links', p.underlineLinks);
  root.toggleAttribute('data-reduce-motion', p.reduceMotion);
  root.setAttribute('data-vlibras', p.vlibras ? 'on' : 'off');
  if (p.vlibras) ensureVLibras();
}

let current = read();
const listeners = new Set<() => void>();

export function setPrefs(patch: Partial<A11yPrefs>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(current));
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
  applyPrefs(current);
  listeners.forEach((l) => l());
}

export function resetPrefs() {
  setPrefs({ ...DEFAULT_PREFS });
}

export function useA11yPrefs(): A11yPrefs {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}

/** Garante as preferências aplicadas ao iniciar o app (o index.html já fez o mesmo antes da renderização). */
export function initPrefs() {
  applyPrefs(current);
}
