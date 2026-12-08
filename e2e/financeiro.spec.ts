import { expect, test, type Page } from '@playwright/test';

/** Fase 8C — financeiro: lançamento parcelado, baixa, visão geral e restrição ao administrador (seed da API, senha Sust@2026). */
const PASSWORD = 'Sust@2026';
const SHOTS = process.env.E2E_SCREENSHOTS;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function login(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();
}

test('administrador lança honorários parcelados, dá baixa e acompanha o fluxo de caixa', async ({ page }) => {
  test.setTimeout(120_000);
  const tag = Date.now().toString().slice(-6);
  const description = `Honorários renovação LO ${tag}`;
  const fee = `Taxa de análise LO ${tag}`;
  const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

  await login(page, 'admin@sustsystem.dev');
  await page.getByRole('link', { name: 'Financeiro', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Financeiro' })).toBeVisible();
  await expect(page.getByText('Fluxo de caixa')).toBeVisible();

  // ── Honorários em 3 parcelas, a partir da aba "A receber" ──
  await page.getByRole('tab', { name: 'A receber' }).click();
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const modal = page.getByRole('dialog', { name: 'Novo lançamento' });
  await modal.getByLabel('Descrição').fill(description);
  await modal.getByRole('textbox', { name: 'Categoria' }).click();
  await page.getByRole('option').first().click();
  await modal.getByRole('textbox', { name: 'Cliente' }).fill('Exemplo');
  await page.getByRole('option', { name: /Exemplo Embalagens/ }).click();
  await modal.getByLabel('Valor total').fill('3000');
  await modal.getByRole('textbox', { name: 'Parcelas', exact: true }).fill('3');
  await modal.getByLabel('1º vencimento').fill(today);
  await expect(modal.getByText('Parcela 3')).toBeVisible();
  await expect(modal.getByText('R$ 1.000,00').first()).toBeVisible();
  await shot(page, 'financeiro-novo');
  await modal.getByRole('button', { name: /^Lançar/ }).click();
  await expect(page.getByText('Lançamento criado').last()).toBeVisible();

  // ── O detalhe abre sozinho: baixa da 1ª parcela ──
  const drawer = page.getByRole('dialog', { name: 'Lançamento' });
  await expect(drawer.getByText(description)).toBeVisible();
  await expect(drawer.getByText('0 de 3 parcela(s) quitada(s)', { exact: false })).toBeVisible();
  await drawer.getByRole('button', { name: 'Baixa' }).first().click();
  const settle = page.getByRole('dialog', { name: 'Dar baixa' });
  await expect(settle.getByLabel('Valor pago')).toHaveValue('R$ 1.000,00');
  await settle.getByRole('button', { name: 'Confirmar baixa' }).click();
  await expect(page.getByText('Baixa registrada').last()).toBeVisible();
  await expect(drawer.getByText('1 de 3 parcela(s) quitada(s)', { exact: false })).toBeVisible();
  await expect(drawer.getByText('Paga', { exact: true })).toBeVisible();
  await shot(page, 'financeiro-detalhe');
  await page.keyboard.press('Escape');

  // ── Lista "A receber": a 2ª parcela segue em aberto; a 1ª aparece em "Recebidas" ──
  await page.getByPlaceholder(/Buscar descrição/).fill(tag);
  await expect(page.locator('.installment-row', { hasText: description })).toHaveCount(2);
  await page.getByRole('tab', { name: 'Recebidas' }).click();
  await expect(page.locator('.installment-row', { hasText: description })).toHaveCount(1);
  await expect(page.locator('.installment-row', { hasText: description }).getByText(/Pago em/)).toBeVisible();

  // ── Taxa paga pelo cliente ao órgão (fora do caixa), vencendo hoje ──
  await page.getByRole('tab', { name: 'Taxas e guias de clientes' }).click();
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const feeModal = page.getByRole('dialog', { name: 'Novo lançamento' });
  await feeModal.getByLabel('Descrição').fill(fee);
  await feeModal.getByRole('textbox', { name: 'Categoria' }).click();
  await page.getByRole('option').first().click();
  await feeModal.getByRole('textbox', { name: 'Cliente' }).fill('Exemplo');
  await page.getByRole('option', { name: /Exemplo Embalagens/ }).click();
  await feeModal.getByLabel('Valor total').fill('850,40');
  await feeModal.getByLabel(/^Vencimento/).fill(today);
  await feeModal.getByRole('button', { name: /^Lançar/ }).click();
  await expect(page.getByText('Lançamento criado').last()).toBeVisible();
  await expect(drawer.getByText(fee)).toBeVisible();
  await expect(drawer.getByText('Vence hoje')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  // ── Visão geral: vence hoje nos próximos 7 dias ──
  await page.getByRole('tab', { name: 'Visão geral' }).click();
  await expect(page.locator('.installment-row', { hasText: fee })).toBeVisible();
  await expect(page.getByRole('img', { name: /Fluxo de caixa mensal/ })).toBeVisible();
  await shot(page, 'financeiro-visao');
  await page.getByText('Tabela', { exact: true }).click();
  await expect(page.getByRole('table').first()).toBeVisible();
  await shot(page, 'financeiro-tabela');
});

test('financeiro é exclusivo do administrador', async ({ page }) => {
  await login(page, 'gestor@sustsystem.dev');
  await expect(page.getByRole('link', { name: 'Financeiro', exact: true })).toHaveCount(0);
  await page.goto('/financeiro');
  await expect(page.getByRole('heading', { name: 'Financeiro' })).toHaveCount(0);
});
