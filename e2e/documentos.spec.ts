import { expect, test, type Page } from '@playwright/test';

/** Parte 6 — gestão documental, com os dados do seed da API (senha Sust@2026). */
const PASSWORD = 'Sust@2026';
const SHOTS = process.env.E2E_SCREENSHOTS;
const unique = Date.now().toString().slice(-6);
const TITLE = `Licença de Operação ${unique}`;
const PENDING_TITLE = `Contrato social ${unique}`;
const pdf = (text: string) => Buffer.from(`%PDF-1.4\n% ${text}\n`);
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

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

async function pickOption(page: Page, label: string, option: string | RegExp) {
  await page.getByRole('dialog').getByRole('textbox', { name: label }).click();
  await page.getByRole('option', { name: option }).first().click();
}

test.describe.configure({ mode: 'serial' });

test('gestor cadastra documento com arquivo no empreendimento e uma pendência do cliente', async ({ page }) => {
  await login(page, 'gestor@sustsystem.dev');
  await expect(page.getByText('Pendências de documentos')).toBeVisible();

  // ── Documento com arquivo, pela aba do empreendimento ──
  await page.getByRole('link', { name: 'Empreendimentos' }).first().click();
  await page.getByPlaceholder(/Buscar por nome/).fill('Guarulhos');
  await page.getByText('Unidade Fabril Guarulhos').first().click();
  await page.getByRole('tab', { name: /^Documentos/ }).click();
  await page.getByRole('button', { name: 'Novo documento' }).click();
  const dialog = page.getByRole('dialog');
  await pickOption(page, 'Categoria', 'Licenças e autorizações');
  await dialog.getByLabel('Título').fill(TITLE);
  await dialog.getByLabel('Número / protocolo').fill(`LO ${unique}/2026`);
  await dialog.getByLabel('Órgão / emissor').fill('CETESB');
  await dialog.getByLabel('Validade').fill(inDays(20));
  await dialog.locator('input[type=file]').setInputFiles({ name: 'Licença de Operação.pdf', mimeType: 'application/pdf', buffer: pdf('versão 1') });
  await shot(page, 'doc-01-novo');
  await dialog.getByRole('button', { name: 'Salvar' }).click();

  // Abre o detalhe do documento recém-cadastrado
  const drawer = page.locator('.mantine-Drawer-content');
  await expect(drawer.getByText(TITLE)).toBeVisible();
  await expect(drawer.getByText('Aguardando revisão')).toBeVisible();
  await expect(drawer.getByText('Licença de Operação.pdf')).toBeVisible();
  // Gestor não revisa (permissão da engenheira)
  await expect(drawer.getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
  await shot(page, 'doc-02-detalhe');
  await page.keyboard.press('Escape');

  // ── Pendência sem arquivo, só do cliente, pela página Documentos ──
  await page.getByRole('link', { name: 'Documentos', exact: true }).first().click();
  await page.getByRole('button', { name: 'Novo documento' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Cliente' }).fill('Exemplo');
  await page.getByRole('option', { name: /Exemplo Embalagens/ }).first().click();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Empreendimento' })).toHaveValue('Nenhum — documento do cliente');
  await pickOption(page, 'Categoria', 'Documentos pessoais e societários');
  await page.getByRole('dialog').getByLabel('Título').fill(PENDING_TITLE);
  await page.getByRole('dialog').getByLabel('Prazo para obter / enviar').fill(inDays(-2));
  await expect(page.getByText(/entra em Pendências/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  await expect(page.locator('.mantine-Drawer-content').getByText(PENDING_TITLE)).toBeVisible();
  await page.keyboard.press('Escape');

  // Filtro "Prazo vencido" mostra a pendência atrasada
  await page.getByText(/^Prazo vencido/).click();
  await expect(page).toHaveURL(/situacao=overdue/);
  await expect(page.getByRole('row', { name: new RegExp(PENDING_TITLE) })).toContainText('Documento do cliente');
  await expect(page.getByRole('row', { name: new RegExp(PENDING_TITLE) })).toContainText('(atrasado)');
  await shot(page, 'doc-03-pendencias');
});

test('engenheira reprova, recebe nova versão e aprova', async ({ page }) => {
  await login(page, 'engenheira@sustsystem.dev');
  await page.getByText('Aguardando revisão').first().click(); // cartão do painel
  await expect(page).toHaveURL(/\/documentos\?situacao=review/);
  await page.getByRole('button', { name: TITLE }).click();
  const drawer = page.locator('.mantine-Drawer-content');

  // Reprovar exige motivo
  await drawer.getByRole('button', { name: 'Reprovar' }).click();
  const modal = page.getByRole('dialog', { name: 'Reprovar documento' });
  await expect(modal.getByRole('button', { name: 'Reprovar' })).toBeDisabled();
  await modal.getByLabel('Motivo').fill('Falta a página com as condicionantes');
  await modal.getByRole('button', { name: 'Reprovar' }).click();
  await expect(drawer.getByText('Versão 1 reprovada')).toBeVisible();

  // Nova versão
  await drawer.locator('input[type=file]').setInputFiles({ name: 'LO completa.pdf', mimeType: 'application/pdf', buffer: pdf('versão 2') });
  await drawer.getByPlaceholder(/O que mudou/).fill('Cópia completa');
  await drawer.getByRole('button', { name: 'Enviar versão 2' }).click();
  await expect(drawer.getByText('LO completa.pdf')).toBeVisible();
  await expect(drawer.getByText('Cópia completa')).toBeVisible();
  await expect(drawer.getByText('Licença de Operação.pdf')).toBeVisible(); // versão 1 preservada

  await drawer.getByRole('button', { name: 'Aprovar' }).click();
  await expect(drawer.getByText('Aprovado', { exact: true })).toBeVisible();

  // Download com o nome original (acentos preservados)
  const download = page.waitForEvent('download');
  await drawer.getByRole('button', { name: 'Baixar versão 1' }).click();
  expect((await download).suggestedFilename()).toBe('Licença de Operação.pdf');
  await shot(page, 'doc-04-aprovado');
});

test('técnico de campo não vê documentos do cliente nem configura categorias', async ({ page }) => {
  await login(page, 'tecnico@sustsystem.dev');
  await expect(page.getByRole('link', { name: 'Documentos', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Categorias de documento' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Documentos', exact: true }).click();
  await page.getByPlaceholder(/Buscar/).fill(unique);
  await expect(page.getByText(PENDING_TITLE)).toHaveCount(0);
});
