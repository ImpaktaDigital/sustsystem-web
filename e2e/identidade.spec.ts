import { expect, test, type Page } from '@playwright/test';

/** Identidade visual: o administrador define logo e cores; os demais herdam e não editam. Dados do seed da API. */
const PASSWORD = 'Sust@2026';
const SHOTS = process.env.E2E_SCREENSHOTS;
const PAGE = '/configuracoes/identidade-visual';

const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const cssVar = (page: Page, name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

// Logo com script embutido: precisa chegar ao servidor só como imagem
const LOGO = {
  name: 'logo.svg',
  mimeType: 'image/svg+xml',
  buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 600 300"><script>window.__hacked = true</script>
    <circle cx="150" cy="150" r="60" fill="#0f4c81"/><path d="M110 170 L150 100 L190 170 Z" fill="#f2a900"/>
    <text x="230" y="172" font-family="Arial" font-size="62" font-weight="800" fill="#0f4c81">Atlântica</text></svg>`),
};
const WHITE_LOGO = {
  ...LOGO,
  buffer: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"><text x="10" y="85" font-family="Arial" font-size="70" font-weight="800" fill="#fff">Atlântica</text></svg>`),
};

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();
}

test.describe.configure({ mode: 'serial' });

// Parte (e termina) sempre no padrão, mesmo que uma execução anterior tenha sido interrompida
const API = process.env.E2E_API_URL ?? 'http://localhost:3333/api/v1';
test.beforeAll(async ({ request }) => {
  const { accessToken } = await (await request.post(`${API}/auth/login`, { data: { email: 'admin@sustsystem.dev', password: PASSWORD } })).json();
  const res = await request.patch(`${API}/organization/branding`, {
    headers: { authorization: `Bearer ${accessToken}` },
    data: { primaryColor: null, secondaryColor: null, logo: null, logoOnPrimary: false },
  });
  expect(res.ok()).toBe(true);
});

test('administrador define logo e cores, com prévia antes de salvar', async ({ page }) => {
  await login(page, 'admin@sustsystem.dev');
  await page.getByRole('link', { name: 'Identidade visual' }).click();
  await page.getByRole('textbox', { name: 'Cor primária' }).fill('#0f4c81');
  await page.getByRole('textbox', { name: 'Cor secundária' }).fill('#f2a900');
  await page.locator('input[type=file]').setInputFiles(LOGO);
  await expect(page.getByTestId('logo-draft')).toHaveAttribute('src', /^data:image\/png/);
  await expect(page.getByText(/só você está vendo/)).toBeVisible();
  expect(await cssVar(page, '--brand-solid')).toBe('#0f4c81');
  await shot(page, '40-identidade-previa');

  // Descartar volta ao que está salvo; sair da página também
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect.poll(() => cssVar(page, '--brand-solid')).not.toBe('#0f4c81');

  await page.getByRole('textbox', { name: 'Cor primária' }).fill('#0f4c81');
  await page.getByRole('textbox', { name: 'Cor secundária' }).fill('#f2a900');
  await page.locator('input[type=file]').setInputFiles(LOGO);
  await expect(page.getByTestId('logo-draft')).toBeVisible();
  await page.getByRole('button', { name: 'Salvar para a organização' }).click();
  await expect(page.getByText('Identidade visual atualizada para toda a organização')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __hacked?: boolean }).__hacked)).toBeUndefined();
  await expect(page.getByTestId('org-logo').first()).toHaveAttribute('src', /\/api\/v1\/branding\/logos\//);
  await page.getByRole('link', { name: 'Painel', exact: true }).click();
  await expect(page.getByTestId('org-logo').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, '41-identidade-painel');
});

test('demais usuários herdam a identidade e não podem editar', async ({ page }) => {
  await login(page, 'engenheira@sustsystem.dev');
  expect(await cssVar(page, '--brand-solid')).toBe('#0f4c81');
  const logo = page.getByTestId('org-logo').first();
  await expect(logo).toBeVisible();
  await expect(page.locator('header .org-brand-name')).toHaveText('SustSystem');
  expect(await logo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(50);
  await expect(page.getByRole('link', { name: 'Identidade visual' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Empreendimentos' }).first().click();
  await page.getByPlaceholder(/Buscar por nome/).fill('Guarulhos');
  await page.getByText('Unidade Fabril Guarulhos').first().click();
  await expect(page.getByText('Áreas e localização')).toBeVisible();
  await page.waitForTimeout(1000);
  await shot(page, '42-identidade-empreendimento');
  await page.getByRole('link', { name: 'Abrir editor geográfico' }).click();
  await expect(page.locator('[data-testid=editor-map] canvas')).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, '43-identidade-editor');

  await page.goto(PAGE);
  await expect(page.getByText('Página não encontrada')).toBeVisible();

  // A tela de entrada lembra a última organização; o cadastro e a política continuam neutros
  await page.getByRole('button', { name: 'Menu do usuário' }).click();
  await page.getByRole('menuitem', { name: 'Sair' }).click();
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByTestId('org-logo')).toBeVisible();
  await expect(page.locator('.org-brand-name')).toHaveText('SustSystem');
  await shot(page, '44-identidade-login');
  await page.setViewportSize({ width: 390, height: 800 });
  await shot(page, '45-identidade-login-celular');
  await page.goto('/privacidade');
  await expect(page.getByText('SustSystem', { exact: true }).first()).toBeVisible();
  expect(await cssVar(page, '--brand-solid')).toBe('#1d5c3f');
});

test('marca clara continua legível e logo branca ganha fundo', async ({ page }) => {
  await login(page, 'admin@sustsystem.dev');
  await page.goto(PAGE);
  await page.getByRole('textbox', { name: 'Cor primária' }).fill('#ffd400');
  await page.getByRole('textbox', { name: 'Cor secundária' }).fill('#00bcd4');
  await expect(page.getByText(/Cor clara/)).toBeVisible();
  await page.locator('input[type=file]').setInputFiles(WHITE_LOGO);
  await expect(page.getByRole('switch', { name: /Exibir a logo/ })).toBeChecked();
  await shot(page, '46-identidade-clara');
  const button = page.getByRole('button', { name: 'Salvar para a organização' });
  expect(await button.evaluate((b) => getComputedStyle(b).color)).toBe('rgb(0, 0, 0)');
  await page.setViewportSize({ width: 390, height: 800 });
  await page.waitForTimeout(400);
  await shot(page, '47-identidade-celular');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test('restaura o padrão do SustSystem', async ({ page }) => {
  await login(page, 'admin@sustsystem.dev');
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Combinação SustSystem' }).click();
  await page.getByRole('button', { name: 'Remover logo' }).click();
  await page.getByRole('button', { name: 'Salvar para a organização' }).click();
  await expect(page.getByText('Identidade visual atualizada para toda a organização')).toBeVisible();
  await expect(page.getByTestId('org-logo')).toHaveCount(0);
  expect(await cssVar(page, '--brand-solid')).toBe('#1d5c3f');
});
