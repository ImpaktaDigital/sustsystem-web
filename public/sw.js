/* Service worker do SustSystem: recebe o push (Web Push) e mostra a notificação, mesmo com a aba fechada. */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'SustSystem', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'SustSystem';
  const options = {
    body: data.body || '',
    tag: data.tag || undefined,
    // Mesma origem substitui a anterior e toca de novo.
    renotify: !!data.tag,
    // Urgente fica na tela até a pessoa agir.
    requireInteraction: !!data.urgent,
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    data: { link: data.link || '/notificacoes', id: data.id || null },
  };
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);
      if ('setAppBadge' in self.navigator && typeof data.badge === 'number') {
        await self.navigator.setAppBadge(data.badge).catch(() => undefined);
      }
      // Abas abertas atualizam o sino e a lista na hora.
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const tab of tabs) tab.postMessage({ type: 'sustsystem:push', id: data.id || null });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.link || '/notificacoes', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const tab = tabs.find((t) => new URL(t.url).origin === self.location.origin);
      if (tab) {
        await tab.focus();
        tab.postMessage({ type: 'sustsystem:open', link: event.notification.data?.link || '/notificacoes' });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
