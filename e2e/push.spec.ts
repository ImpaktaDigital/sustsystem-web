import { expect, test } from '@playwright/test';
import { createECDH, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:https';

/**
 * Fase 8F — push no navegador, de ponta a ponta:
 * ativar → cadastro na API → push de teste criptografado pela API (chega a um serviço de push falso) →
 * entrega ao service worker real (DevTools) → notificação exibida e sino atualizado → remover este navegador.
 *
 * O Chromium de testes não tem serviço de push; a inscrição do navegador é simulada com chaves reais.
 * Pré-requisitos: API com WEB_PUSH_PUBLIC_KEY/PRIVATE_KEY e NODE_TLS_REJECT_UNAUTHORIZED=0;
 * PUSH_TLS_CERT/PUSH_TLS_KEY (certificado autoassinado para o serviço falso em https://localhost:4457).
 */
const PASSWORD = 'Sust@2026';
const SHOTS = process.env.E2E_SCREENSHOTS;

// O headless-shell padrão não tem notificações (Notification.permission fica 'denied'): usa o Chromium completo.
test.use({ channel: 'chromium' });
test.skip(!process.env.PUSH_TLS_CERT, 'defina PUSH_TLS_CERT/PUSH_TLS_KEY para o serviço de push falso');

let server: Server;
const received: Array<{ vapid: boolean; urgency?: string; bytes: number }> = [];

test.beforeAll(async () => {
  server = createServer({ cert: readFileSync(process.env.PUSH_TLS_CERT!), key: readFileSync(process.env.PUSH_TLS_KEY!) }, (req, res) => {
    let bytes = 0;
    req.on('data', (c: Buffer) => (bytes += c.length));
    req.on('end', () => {
      received.push({ vapid: /^vapid t=/.test(req.headers.authorization ?? ''), urgency: req.headers.urgency as string | undefined, bytes });
      res.statusCode = 201;
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(4457, r));
});
test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

test('engenheira ativa o push no navegador, recebe o teste e o aviso aparece na hora', async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['notifications'], { origin: baseURL });

  // Inscrição simulada (o resto é real: service worker, API, criptografia).
  const key = createECDH('prime256v1');
  key.generateKeys();
  const sub = { endpoint: `https://localhost:4457/e2e-${Date.now()}`, keys: { p256dh: key.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
  await context.addInitScript((s) => {
    const fake = {
      endpoint: s.endpoint,
      options: { applicationServerKey: null },
      toJSON: () => ({ endpoint: s.endpoint, keys: s.keys }),
      unsubscribe: async () => { localStorage.removeItem('e2e.sub'); return true; },
    };
    PushManager.prototype.subscribe = async function () { localStorage.setItem('e2e.sub', '1'); return fake as unknown as PushSubscription; };
    PushManager.prototype.getSubscription = async function () { return (localStorage.getItem('e2e.sub') ? fake : null) as unknown as PushSubscription; };
  }, sub);

  await page.goto('/login');
  await page.getByLabel('E-mail').fill('engenheira@sustsystem.dev');
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();

  // Convite no sino
  await page.getByRole('button', { name: /^Notificações/ }).click();
  await expect(page.getByText('Receba os avisos na hora, mesmo com a aba fechada.')).toBeVisible();
  await page.keyboard.press('Escape');

  // Ativar na central
  await page.goto('/notificacoes');
  const card = page.locator('.mantine-Card-root', { hasText: 'Notificações instantâneas' });
  await expect(card.getByText('Este navegador ainda não recebe push.')).toBeVisible();
  // Aparelhos de execuções anteriores saem da lista
  await expect(card.getByText(/Nenhum aparelho|Último push|Nenhum push ainda/).first()).toBeVisible();
  while (await card.getByRole('button', { name: 'Remover aparelho' }).count()) {
    const before = await card.getByRole('button', { name: 'Remover aparelho' }).count();
    await card.getByRole('button', { name: 'Remover aparelho' }).first().click();
    await expect(card.getByRole('button', { name: 'Remover aparelho' })).toHaveCount(before - 1);
  }
  await card.getByRole('button', { name: 'Ativar neste navegador' }).click();
  await expect(card.getByText('Ativo', { exact: true })).toBeVisible();
  await expect(card.getByText('· este navegador')).toBeVisible();
  await expect(card.getByText(/^Chrome no /)).toBeVisible();

  // Push de teste: a API criptografa e envia ao serviço de push
  received.length = 0;
  await card.getByRole('button', { name: 'Enviar teste' }).click();
  await expect(page.getByText(/Teste enviado a 1 de 1 aparelho/)).toBeVisible();
  expect(received).toHaveLength(1);
  expect(received[0].vapid).toBe(true);
  expect(received[0].bytes).toBeGreaterThan(100);
  await expect(card.getByText(/Último push/)).toBeVisible();

  // Entrega ao service worker real: mostra a notificação e avisa a aba (o sino recarrega na hora)
  const cdp = await context.newCDPSession(page);
  const registrationId = new Promise<string>((resolve) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', (e: { registrations: Array<{ registrationId: string; scopeURL: string; isDeleted: boolean }> }) => {
      const reg = e.registrations.find((r) => !r.isDeleted && r.scopeURL.startsWith(baseURL!));
      if (reg) resolve(reg.registrationId);
    }),
  );
  await cdp.send('ServiceWorker.enable');
  const recount = page.waitForRequest((r) => r.url().includes('/notifications/unread-count'));
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: new URL(baseURL!).origin,
    registrationId: await registrationId,
    data: JSON.stringify({ id: null, title: 'Prazo de etapa vence hoje', body: 'LO 123 · Protocolo', link: '/agenda', tag: 'stage-1', urgent: true, badge: 2 }),
  });
  await recount;
  const shown = await page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, tag: n.tag, link: n.data?.link, sticky: n.requireInteraction })));
  expect(shown).toContainEqual({ title: 'Prazo de etapa vence hoje', tag: 'stage-1', link: '/agenda', sticky: true });

  // Silêncio noturno ajustável
  await card.getByRole('textbox', { name: 'Início' }).click();
  await page.getByRole('option', { name: '23h' }).click();
  await expect(card.getByText(/das 23h às 7h/)).toBeVisible();
  await page.reload();
  await expect(card.getByText(/das 23h às 7h/)).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/push-central.png` });
  await card.getByRole('textbox', { name: 'Início' }).click();
  await page.getByRole('option', { name: '22h' }).click();
  await expect(card.getByText(/das 22h às 7h/)).toBeVisible();

  // Remover este navegador cancela a inscrição
  await card.getByRole('button', { name: 'Remover aparelho' }).first().click();
  await expect(card.getByText('Este navegador ainda não recebe push.')).toBeVisible();
  await expect(card.getByText(/Nenhum aparelho/)).toBeVisible();
});
