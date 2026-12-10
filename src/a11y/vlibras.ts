/**
 * VLibras (tradutor de Libras do governo federal — https://www.gov.br/governodigital/pt-br/vlibras).
 * O script só é baixado quando o tradutor está ligado nas preferências; desligado, o botão fica oculto
 * (styles.css: html[data-vlibras='off']). A versão 7 cria sozinha o botão (#vlibras-access-wrapper)
 * e, ao abrir, o painel do avatar (#vlibras-app-root).
 */
const SCRIPT_URL = 'https://vlibras.gov.br/app/vlibras-plugin.js';
const APP_URL = 'https://vlibras.gov.br/app';

let requested = false;

export function ensureVLibras() {
  if (requested || typeof document === 'undefined') return;
  requested = true;
  const s = document.createElement('script');
  s.src = SCRIPT_URL;
  s.async = true;
  s.onload = () => {
    const w = window as unknown as { VLibras?: { Widget: new (path: string) => unknown } };
    if (w.VLibras) new w.VLibras.Widget(APP_URL);
  };
  // Fora do ar ou bloqueado: o sistema segue normalmente, sem o tradutor
  s.onerror = () => undefined;
  document.body.appendChild(s);
}
