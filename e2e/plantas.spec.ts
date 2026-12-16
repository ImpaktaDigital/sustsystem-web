import { expect, test, type Page } from '@playwright/test';

/** Parte 4 — elementos pontuais e plantas em PDF, com os dados do seed da API (senha Sust@2026). */
const PASSWORD = 'Sust@2026';
const SHOTS = process.env.E2E_SCREENSHOTS;
const unique = Date.now().toString().slice(-6);

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();
}

async function openEnterprise(page: Page) {
  await page.getByRole('link', { name: 'Empreendimentos' }).first().click();
  await page.getByPlaceholder(/Buscar por nome/).fill('Guarulhos');
  await page.getByText('Unidade Fabril Guarulhos').first().click();
  await expect(page.getByText('Áreas e localização')).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

/** Aguarda `n` downloads disparados por uma ação (planta + relatório). */
function collectDownloads(page: Page, n: number) {
  return new Promise<import('@playwright/test').Download[]>((resolve) => {
    const list: import('@playwright/test').Download[] = [];
    const on = (d: import('@playwright/test').Download) => {
      list.push(d);
      if (list.length === n) { page.off('download', on); resolve(list); }
    };
    page.on('download', on);
  });
}

/** Polyline com 6 casas decimais (formato do traçado do Valhalla). */
function polyline6(points: Array<[number, number]>) {
  let out = '';
  let plat = 0, plng = 0;
  const enc = (v: number) => {
    let x = v < 0 ? ~(v << 1) : v << 1;
    while (x >= 0x20) { out += String.fromCharCode((0x20 | (x & 0x1f)) + 63); x >>= 5; }
    out += String.fromCharCode(x + 63);
  };
  for (const [lng, lat] of points) {
    const la = Math.round(lat * 1e6), ln = Math.round(lng * 1e6);
    enc(la - plat); enc(ln - plng);
    plat = la; plng = ln;
  }
  return out;
}

/** Busca de endereços (Photon) e rotas (Valhalla) simuladas: o teste não depende dos serviços públicos. */
/** Respostas da API para o Google Maps (o ambiente de teste não tem chave); conta as chamadas ao serviço livre de reserva. */
async function mockGoogle(page: Page) {
  const fallback = { photon: 0, valhalla: 0 };
  page.on('request', (r) => {
    if (r.url().startsWith('https://photon.komoot.io/')) fallback.photon++;
    if (r.url().startsWith('https://valhalla1.openstreetmap.de/')) fallback.valhalla++;
  });
  await page.route(/\/api\/v1\/maps\/places\?/, (route) => route.fulfill({
    json: [{ placeId: 'ChIJ-teste-guarulhos', label: 'Praça Getúlio Vargas', detail: 'Centro, Guarulhos - SP, 07011-000' }],
  }));
  await page.route(/\/api\/v1\/maps\/places\/ChIJ-teste-guarulhos/, (route) => route.fulfill({
    json: { label: 'Praça Getúlio Vargas - Centro, Guarulhos - SP, 07011-000', point: [-46.5333, -23.4689] },
  }));
  await page.route(/\/api\/v1\/maps\/route$/, (route) => {
    const { origin, destination } = route.request().postDataJSON() as { origin: { label: string; point: [number, number] }; destination: { label: string; point: [number, number] } };
    const mid: [number, number] = [origin.point[0], destination.point[1]];
    return route.fulfill({ json: {
      origin, destination, distanceM: 3200, durationS: 420, geometry: [origin.point, mid, destination.point],
      steps: [
        { instruction: 'Siga na direção sul na Rua Dom Pedro II.', streets: ['Rua Dom Pedro II'], distanceM: 1400, durationS: 200, point: origin.point, type: 2 },
        { instruction: 'Vire à direita na Avenida Tiradentes.', streets: ['Avenida Tiradentes'], distanceM: 1800, durationS: 220, point: mid, type: 0 },
        { instruction: 'Você chegou ao destino.', streets: [], distanceM: 0, durationS: 0, point: destination.point, type: 4 },
      ],
      hasToll: false, hasFerry: false, hasHighway: false, provider: 'Google Maps Platform (Routes API)', computedAt: new Date().toISOString(),
    } });
  });
  return fallback;
}

/**
 * Mapa do Google simulado: a API devolve uma chave de navegador de teste e o script do Google é trocado por uma versão
 * mínima que registra marcadores, linhas e o clique no mapa (window.__gm) — testa a integração sem chave real.
 */
async function mockGoogleMap(page: Page) {
  await page.route(/\/api\/v1\/maps\/config$/, (route) => route.fulfill({ json: { browserKey: 'chave-de-teste', server: true } }));
  await page.route('https://maps.googleapis.com/maps/api/js**', (route) => route.fulfill({ contentType: 'text/javascript', body: `
    window.__gm = { markers: [], polylines: [], polygons: [], click: null, pan: null };
    const reg = (list, x) => window.__gm[list].push(x);
    const unreg = (list, x) => { window.__gm[list] = window.__gm[list].filter((y) => y !== x); };
    window.google = { maps: {
      SymbolPath: { CIRCLE: 0 },
      Map: class { constructor(el) { el.dataset.gm = 'ok'; this.z = 13; }
        addListener(ev, fn) { if (ev === 'click') window.__gm.click = fn; } setOptions() {} fitBounds() {} setCenter() {}
        setZoom(z) { this.z = z; } getZoom() { return this.z; } panTo(p) { window.__gm.pan = p; } },
      Marker: class { constructor(o) { this.o = o; this.l = {}; reg('markers', this); }
        setMap(m) { if (!m) unreg('markers', this); } setPosition(p) { this.o.position = p; } addListener(ev, fn) { this.l[ev] = fn; } },
      Polyline: class { constructor() { reg('polylines', this); } setMap(m) { if (!m) unreg('polylines', this); } },
      Polygon: class { constructor(o) { this.o = o; this.l = {}; this.path = o.paths; reg('polygons', this); }
        setMap(m) { if (!m) unreg('polygons', this); } setPaths(p) { this.path = p; } setPath(p) { this.path = p; } setOptions(o) { Object.assign(this.o, o); }
        getPath() { return { getArray: () => this.path.map((p) => ({ toJSON: () => p })) }; } addListener(ev, fn) { this.l[ev] = fn; } },
      LatLngBounds: class { extend() {} },
    } };
    window[new URL(document.currentScript.src).searchParams.get('callback')]();
  ` }));
  await page.route('https://nominatim.openstreetmap.org/reverse**', (route) => route.fulfill({
    json: { address: { road: 'Rua Felício Marcondes', house_number: '50', suburb: 'Centro', city: 'Guarulhos', state: 'São Paulo', 'ISO3166-2-lvl4': 'BR-SP', postcode: '07010-000', country_code: 'br' } },
  }));
  return {
    labels: () => page.evaluate(() => (window as unknown as { __gm: { markers: Array<{ o: { label?: { text: string } } }> } }).__gm.markers.map((m) => m.o.label?.text).filter(Boolean).sort()),
    lines: () => page.evaluate(() => (window as unknown as { __gm: { polylines: unknown[] } }).__gm.polylines.length),
    click: (lat: number, lng: number) => page.evaluate(([la, ln]) => (window as unknown as { __gm: { click: (e: unknown) => void } }).__gm.click({ latLng: { lat: () => la, lng: () => ln } }), [lat, lng]),
    pan: () => page.evaluate(() => (window as unknown as { __gm: { pan: unknown } }).__gm.pan),
    /** Quadro da folha: contorno arrastável e alças dos cantos. */
    frame: () => page.evaluate(() => {
      const gm = (window as unknown as { __gm: { polygons: Array<{ o: { draggable?: boolean } }>; markers: Array<{ o: { draggable?: boolean; label?: unknown } }> } }).__gm;
      return { boxes: gm.polygons.filter((p) => p.o.draggable !== undefined).length, handles: gm.markers.filter((m) => m.o.draggable && !m.o.label).length };
    }),
    /** Puxa a alça do canto 2 para fora (fator > 1) ou para dentro (< 1). */
    resize: (factor: number) => page.evaluate((k) => {
      type LL = { lat: number; lng: number };
      const gm = (window as unknown as { __gm: { polygons: Array<{ o: { draggable?: boolean }; path: LL[] }>; markers: Array<{ o: { draggable?: boolean; label?: unknown }; l: Record<string, (e?: unknown) => void> }> } }).__gm;
      const box = gm.polygons.find((p) => p.o.draggable !== undefined)!;
      const c = box.path;
      const mid = { lat: (c[0].lat + c[2].lat) / 2, lng: (c[0].lng + c[2].lng) / 2 };
      const to = { lat: mid.lat + (c[2].lat - mid.lat) * k, lng: mid.lng + (c[2].lng - mid.lng) * k };
      const h = gm.markers.filter((m) => m.o.draggable && !m.o.label)[2];
      h.l.dragstart();
      h.l.dragend({ latLng: { toJSON: () => to } });
    }, factor),
  };
}

async function mockRouting(page: Page) {
  await page.route('https://photon.komoot.io/api/**', (route) => route.fulfill({
    json: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [-46.5333, -23.4689] }, properties: { name: 'Praça Getúlio Vargas', street: 'Praça Getúlio Vargas', district: 'Centro', city: 'Guarulhos', state: 'São Paulo', postcode: '07011-000' } }] },
  }));
  await page.route('https://valhalla1.openstreetmap.de/route**', (route) => {
    const body = JSON.parse(new URL(route.request().url()).searchParams.get('json')!);
    const [a, b] = body.locations as Array<{ lat: number; lon: number }>;
    const mid: [number, number] = [a.lon, b.lat];
    const shape: Array<[number, number]> = [[a.lon, a.lat], mid, [b.lon, b.lat]];
    return route.fulfill({ json: { trip: {
      summary: { length: 3.2, time: 420, has_highway: false, has_toll: false, has_ferry: false },
      legs: [{ shape: polyline6(shape), maneuvers: [
        { type: 2, instruction: 'Dirija para sul na Rua Dom Pedro II.', street_names: ['Rua Dom Pedro II'], length: 1.4, time: 200, begin_shape_index: 0 },
        { type: 10, instruction: 'Vire à direita para Avenida Tiradentes.', street_names: ['Avenida Tiradentes'], length: 1.8, time: 220, begin_shape_index: 1 },
        { type: 4, instruction: 'Você chegou ao seu destino.', length: 0, time: 0, begin_shape_index: 2 },
      ] }],
    } } });
  });
}

test('engenheira posiciona elemento, gera prévia e emite planta de delimitação', async ({ page }) => {
  test.setTimeout(240_000);
  await login(page, 'engenheira@sustsystem.dev');
  await openEnterprise(page);
  // Projeto com menos de 1 km: o mapa do detalhe abre em "Mapa", não em satélite
  await expect(page.getByRole('radio', { name: 'Mapa' })).toBeChecked();

  // ── Elemento pontual no editor ──
  await page.getByRole('link', { name: 'Abrir editor geográfico' }).click();
  await expect(page.locator('[data-testid=editor-map] canvas')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Mapa' })).toBeChecked(); // editor também segue a regra (< 1 km → mapa)
  await page.waitForTimeout(1500);
  await expect(page.locator('.el-marker').first()).toBeVisible(); // elementos do seed
  await page.getByRole('button', { name: 'Elemento', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Extintor PQS' }).click();
  const box = (await page.locator('[data-testid=editor-map] canvas').boundingBox())!;
  // Clica num ponto livre (execuções anteriores deixam marcadores no banco local; clicar num deles o seleciona)
  for (const [dx, dy] of [[40, 30], [-160, -120], [180, -150], [-200, 160], [220, 140]]) {
    await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
    await page.waitForTimeout(800);
    if (await page.getByText('Novo elemento').isVisible()) break;
    // caiu num marcador existente: volta ao modo de posicionar
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Elemento', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Extintor PQS', exact: true }).click();
    await expect(page.getByText('Clique no mapa para posicionar o elemento')).toBeVisible();
  }
  await expect(page.getByText('Novo elemento')).toBeVisible();
  await expect(page.getByLabel('Rótulo')).toHaveValue(/^PQS-\d{2}$/);
  await page.getByLabel('Rótulo').fill(`E-${unique}`);
  await page.getByLabel('Especificação').fill('PQS ABC 12 kg — 3-A:40-BC');
  await shot(page, '30-editor-elemento');
  await page.getByRole('button', { name: 'Salvar elemento' }).click();
  await expect(page.getByText(`Elemento E-${unique} salvo`)).toBeVisible();
  await page.getByRole('tab', { name: /Camadas/ }).click();
  await expect(page.locator(`button[aria-label="Elemento E-${unique}"]`)).toBeVisible();

  // ── Planta de delimitação ──
  await page.getByRole('link', { name: 'Voltar ao empreendimento' }).click();
  await page.getByRole('tab', { name: 'Plantas' }).click();
  await page.getByRole('button', { name: 'Nova planta' }).click();
  await page.getByRole('menuitem', { name: 'Planta de delimitação' }).click();
  await expect(page.getByRole('heading', { name: 'Nova planta de delimitação' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Responsável técnico' })).toHaveValue(/^Elisa Engenheira/); // nome · CREA
  await expect(page.getByRole('textbox', { name: 'Cotas (medida de cada lado)' })).toHaveValue('Todas as áreas'); // padrão na delimitação
  await expect(page.getByRole('textbox', { name: 'Fundo da planta' })).toHaveValue('Automático (mapa)'); // projeto com menos de 1 km
  // Enquadramento: moldura no mapa, escala em passos (−/+) e indicador de ocupação
  await expect(page.getByTestId('plant-frame-map')).toBeVisible();
  // Arrastar a moldura reposiciona a planta (o centro deixa de ser o automático)
  const reset = page.getByRole('button', { name: 'Ajustar automaticamente' });
  await expect(reset).toBeDisabled();
  await page.getByTestId('plant-frame-map').scrollIntoViewIfNeeded(); // fica abaixo da prévia
  await page.waitForTimeout(1500); // mapa enquadrado
  const fm = (await page.getByTestId('plant-frame-map').boundingBox())!;
  await page.mouse.move(fm.x + fm.width / 2, fm.y + fm.height / 2);
  await page.mouse.down();
  await page.mouse.move(fm.x + fm.width / 2 + 60, fm.y + fm.height / 2 + 30, { steps: 8 });
  await page.mouse.up();
  await expect(reset).toBeEnabled();
  await reset.click();
  const scaleBox = page.getByRole('textbox', { name: 'Escala' });
  await expect(scaleBox).toHaveValue(/^Automática \(1:/);
  const autoScale = Number((await scaleBox.inputValue()).match(/1:([\d.]+)/)![1].replace(/\./g, ''));
  const scaleOf = async () => Number((await scaleBox.inputValue()).match(/1:([\d.]+)/)![1].replace(/\./g, ''));
  await page.getByRole('button', { name: 'Afastar' }).click();
  const wider = await scaleOf();
  expect(wider).toBeGreaterThan(autoScale);
  await expect(page.getByTestId('frame-status')).toContainText('Projeto inteiro na folha');
  await page.getByRole('button', { name: 'Ajustar automaticamente' }).click();
  await expect(scaleBox).toHaveValue(/^Automática/);
  // Arrastar um canto para fora aumenta a área (escala maior); para dentro, diminui
  const dragCorner = async (factor: number) => {
    await page.waitForTimeout(1200); // mapa parado (cantos atualizados)
    const corners = JSON.parse((await page.getByTestId('plant-frame-map').getAttribute('data-frame-corners'))!) as Array<[number, number]>;
    const [cx, cy] = [(corners[0][0] + corners[2][0]) / 2, (corners[0][1] + corners[2][1]) / 2];
    const [x, y] = corners[2];
    const box = (await page.getByTestId('plant-frame-map').boundingBox())!;
    await page.mouse.move(box.x + x, box.y + y);
    await page.mouse.down();
    await page.mouse.move(box.x + cx + (x - cx) * factor, box.y + cy + (y - cy) * factor, { steps: 10 });
    await page.mouse.up();
  };
  await dragCorner(1.3);
  await expect(scaleBox).not.toHaveValue(/^Automática/);
  const bigger = await scaleOf();
  expect(bigger).toBeGreaterThan(autoScale);
  await dragCorner(0.6);
  await expect.poll(scaleOf).toBeLessThan(bigger);
  await page.getByRole('button', { name: 'Ajustar automaticamente' }).click();
  await expect(scaleBox).toHaveValue(/^Automática/);
  await page.getByRole('button', { name: 'Prévia da planta' }).click();
  await expect(page.getByTestId('plant-preview')).toBeVisible({ timeout: 120_000 });
  await shot(page, '31-planta-previa');
  await page.getByRole('button', { name: 'Prévia do relatório' }).click();
  await expect(page.getByTitle('Prévia do relatório')).toBeVisible({ timeout: 120_000 });

  const issueButton = page.getByRole('button', { name: /^Emitir R\d{2}$/ });
  const revision = (await issueButton.textContent())!.replace('Emitir ', '');
  await issueButton.click();
  const downloads = collectDownloads(page, 2);
  await page.getByRole('dialog').getByRole('button', { name: 'Emitir e baixar PDFs' }).click();
  const [pdf, memorial] = await downloads;
  expect(pdf.suggestedFilename()).toBe(`unidade-fabril-guarulhos-planta-delimitacao-${revision}.pdf`);
  expect(memorial.suggestedFilename()).toBe(`unidade-fabril-guarulhos-memorial-descritivo-${revision}.pdf`);
  if (SHOTS) { await pdf.saveAs(`${SHOTS}/planta-emitida.pdf`); await memorial.saveAs(`${SHOTS}/memorial-descritivo.pdf`); }
  await expect(page.getByText(new RegExp(`Planta de delimitação ${revision} emitida`))).toBeVisible();
  // O banco de testes acumula revisões de execuções anteriores: mostra mais por página para achar a nova
  await page.getByRole('textbox', { name: 'Resultados por página' }).click();
  await page.getByRole('option', { name: '50', exact: true }).click();
  await expect(page.getByRole('cell', { name: revision }).first()).toBeVisible();
  // O PDF emitido fica arquivado no storage
  await expect(page.getByRole('row', { name: new RegExp(revision) }).first().getByText(/^Arquivado · /)).toBeVisible();
  await shot(page, '32-plantas-lista');

  // Novo download da revisão emitida (o arquivo arquivado, com o mesmo nome)
  const [again] = await Promise.all([
    page.waitForEvent('download', { timeout: 120_000 }),
    page.getByRole('row', { name: new RegExp(revision) }).first().getByRole('button', { name: 'Baixar PDF' }).click(),
  ]);
  expect(again.suggestedFilename()).toBe(`unidade-fabril-guarulhos-planta-delimitacao-${revision}.pdf`);
});

test('gestor emite planta de percurso com roteiro e configura símbolo', async ({ page }) => {
  test.setTimeout(240_000);
  await mockRouting(page);
  const fallback = await mockGoogle(page);
  const gm = await mockGoogleMap(page);
  await login(page, 'gestor@sustsystem.dev');
  await openEnterprise(page);
  await page.getByRole('tab', { name: 'Plantas' }).click();
  await page.getByRole('button', { name: 'Nova planta' }).click();
  await expect(page.getByRole('menuitem', { name: 'Planta de localização' })).toHaveCount(0); // substituída pela de percurso
  await page.getByRole('menuitem', { name: 'Planta de percurso' }).click();
  await expect(page.getByRole('heading', { name: 'Nova planta de percurso' })).toBeVisible();
  await expect(page.getByText('Informe o endereço de partida para traçar o percurso.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Emitir R\d{2}$/ })).toBeDisabled();

  // Mapa do Google com o destino (B); sem partida, um toque no mapa já marca o A e traça a rota
  await expect(page.getByTestId('google-route-map')).toHaveAttribute('data-gm', 'ok');
  await expect.poll(gm.labels).toEqual(['B']);
  await gm.click(-23.4655, -46.5322);
  await expect(page.getByTestId('route-origin')).toHaveValue('Rua Felício Marcondes, 50 — Centro — Guarulhos/SP');
  await expect(page.getByTestId('route-summary')).toContainText('3,2 km');
  await expect.poll(gm.labels).toEqual(['A', 'B']);
  expect(await gm.lines()).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole('link', { name: 'Conferir no Google Maps' })).toHaveAttribute('href', /google\.com\/maps\/dir\/\?api=1&origin=-23\.4655%2C-46\.5322/);
  // Quadro da folha no mesmo mapa: puxar um canto para fora aumenta a área (escala maior)
  await expect.poll(gm.frame).toEqual({ boxes: 1, handles: 4 });
  const scaleBox = page.getByRole('textbox', { name: 'Escala' });
  await expect(scaleBox).toHaveValue(/^Automática \(1:/);
  const autoScale = Number((await scaleBox.inputValue()).match(/1:([\d.]+)/)![1].replace(/\./g, ''));
  await gm.resize(2.2);
  await expect(scaleBox).not.toHaveValue(/^Automática/);
  expect(Number((await scaleBox.inputValue()).replace('1:', '').replace(/\./g, ''))).toBeGreaterThan(autoScale);
  await expect(page.getByTestId('frame-status')).toContainText('Sobra espaço');
  await page.getByRole('button', { name: 'Ajustar automaticamente' }).click();
  await expect(scaleBox).toHaveValue(/^Automática/);
  // Roteiro numerado: clicar numa etapa leva o mapa até ela
  await page.getByTestId('route-steps').getByRole('button').nth(1).click();
  await expect.poll(gm.pan).not.toBeNull();

  // Partida como no app de transporte: digita, escolhe a sugestão e a rota é refeita
  await page.getByRole('button', { name: 'Limpar partida' }).click();
  await page.getByTestId('route-origin').fill('Praça Getúlio');
  await expect(page.getByText('Sugestões do Google Maps')).toBeVisible();
  await page.getByRole('option', { name: /Praça Getúlio Vargas/ }).click();
  await expect(page.getByTestId('route-origin')).toHaveValue('Praça Getúlio Vargas - Centro, Guarulhos - SP, 07011-000');
  await expect(page.getByTestId('route-summary')).toContainText('3,2 km');
  await expect(page.getByTestId('route-summary')).toContainText('3 etapas');
  expect(fallback).toEqual({ photon: 0, valhalla: 0 }); // Google respondeu: o serviço de reserva não foi consultado
  await shot(page, '34-percurso-rota');
  await page.getByRole('button', { name: 'Prévia do relatório' }).click();
  await expect(page.getByTitle('Prévia do relatório')).toBeVisible({ timeout: 120_000 });

  await page.getByRole('button', { name: /^Emitir R\d{2}$/ }).click();
  const downloads = collectDownloads(page, 2);
  await page.getByRole('dialog').getByRole('button', { name: 'Emitir e baixar PDFs' }).click();
  const [pdf, report] = await downloads;
  expect(pdf.suggestedFilename()).toMatch(/planta-percurso-R\d{2}\.pdf$/);
  expect(report.suggestedFilename()).toMatch(/relatorio-localizacao-acesso-R\d{2}\.pdf$/);
  if (SHOTS) { await pdf.saveAs(`${SHOTS}/planta-percurso-emitida.pdf`); await report.saveAs(`${SHOTS}/relatorio-percurso.pdf`); }
  await expect(page.getByText(/Planta de percurso R\d{2} emitida/)).toBeVisible();

  await page.getByRole('link', { name: 'Tipos de área, símbolos e linhas' }).click();
  await page.getByRole('tab', { name: 'Elementos pontuais' }).click();
  await page.getByRole('button', { name: 'Novo tipo de elemento' }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Nome').fill(`Caixa separadora ${unique}`);
  await modal.getByLabel('Sigla').fill('csao');
  await expect(modal.getByLabel('Sigla')).toHaveValue('CSAO');
  await modal.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Tipo de elemento criado')).toBeVisible();
  await page.getByRole('textbox', { name: 'Resultados por página' }).first().click();
  await page.getByRole('option', { name: '50', exact: true }).click();
  await expect(page.getByText(`Caixa separadora ${unique}`)).toBeVisible();
  await shot(page, '33-tipos-elemento');
});
