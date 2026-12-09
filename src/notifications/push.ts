import { api } from '../api/client';

/**
 * Push no navegador (Web Push): o service worker (public/sw.js) mostra o aviso mesmo com a aba fechada.
 * A inscrição fica no navegador; a API guarda o endereço e as chaves em /notifications/devices.
 */

export type PushStatus = 'unsupported' | 'unconfigured' | 'denied' | 'off' | 'on';

const SW_URL = '/sw.js';
const DEVICE_KEY = 'sustsystem.pushDevice';

/** Id do cadastro deste navegador na API (para marcar "este navegador" na lista). */
export const thisDeviceId = () => localStorage.getItem(DEVICE_KEY);

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

let publicKey: Promise<string | null> | null = null;
const serverKey = () => (publicKey ??= api.get<{ webPublicKey: string | null }>('/notifications/push/config').then((c) => c.webPublicKey).catch(() => null));

async function registration() {
  return (await navigator.serviceWorker.getRegistration(SW_URL)) ?? navigator.serviceWorker.register(SW_URL);
}

/** Nome curto do navegador para a lista de aparelhos ("Chrome no Windows"). */
export function browserLabel(ua = navigator.userAgent): string {
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} no ${os}` : browser;
}

async function send(sub: PushSubscription) {
  const json = sub.toJSON();
  const { id } = await api.post<{ id: string }>('/notifications/devices', {
    platform: 'WEB',
    token: json.endpoint,
    keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth },
    label: browserLabel(),
  });
  localStorage.setItem(DEVICE_KEY, id);
}

export async function pushStatus(): Promise<PushStatus> {
  if (!pushSupported()) return 'unsupported';
  if (!(await serverKey())) return 'unconfigured';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission !== 'granted') return 'off';
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off';
}

/** Pede a permissão (precisa vir de um clique), inscreve o navegador e registra na API. */
export async function enablePush(): Promise<PushStatus> {
  if (!pushSupported()) return 'unsupported';
  const key = await serverKey();
  if (!key) return 'unconfigured';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // Inscrição feita com outra chave do servidor não funciona mais: refaz.
  const current = sub?.options.applicationServerKey;
  if (sub && current && btoa(String.fromCharCode(...new Uint8Array(current))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await send(sub);
  return 'on';
}

/** A cada entrada: se o navegador já está inscrito, renova o vínculo com a conta atual (sem pedir nada). */
export async function renewPush(): Promise<void> {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  const sub = await reg?.pushManager.getSubscription();
  if (sub) await send(sub);
}

/** Ao sair da conta: este navegador para de receber push dela. */
export async function releasePush(): Promise<void> {
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  const sub = await reg?.pushManager.getSubscription();
  localStorage.removeItem(DEVICE_KEY);
  if (!sub) return;
  await api.post('/notifications/devices/unregister', { token: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe().catch(() => undefined);
}

/** Mensagens do service worker para as abas abertas (push chegou / clique no aviso). */
export function listenPushMessages(handlers: { onPush: () => void; onOpen: (link: string) => void }) {
  if (!pushSupported()) return () => undefined;
  const listener = (event: MessageEvent) => {
    if (event.data?.type === 'sustsystem:push') handlers.onPush();
    if (event.data?.type === 'sustsystem:open' && typeof event.data.link === 'string') handlers.onOpen(event.data.link);
  };
  navigator.serviceWorker.addEventListener('message', listener);
  return () => navigator.serviceWorker.removeEventListener('message', listener);
}
