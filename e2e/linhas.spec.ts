import { expect, test, type Page } from '@playwright/test';

/** Fase 8A — linhas no editor: dois cliques no mapa ou coordenadas dos dois pontos (seed da API, senha Sust@2026). */
const PASSWORD = 'Sust@2026';
const SHOTS = process.env.E2E_SCREENSHOTS;

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

/** "343.123,456" → 343123.456 */
const num = (s: string) => Number(s.replace(/\./g, '').replace(',', '.'));
const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

test('engenheira cria linha por dois cliques e por coordenadas, ajusta e arquiva', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/login');
  await page.getByLabel('E-mail').fill('engenheira@sustsystem.dev');
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: /^Olá,/ })).toBeVisible();
  await page.getByRole('link', { name: 'Empreendimentos' }).first().click();
  await page.getByPlaceholder(/Buscar por nome/).fill('Guarulhos');
  await page.getByText('Unidade Fabril Guarulhos').first().click();
  await page.getByRole('link', { name: 'Abrir editor geográfico' }).click();
  const canvas = page.locator('[data-testid=editor-map] canvas');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(1500);
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  // ── Dois cliques no mapa ──
  await page.getByRole('button', { name: 'Linha', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Cerca / muro' }).click();
  await expect(page.getByText(/Clique no ponto inicial e no ponto final/)).toBeVisible();
  await page.mouse.click(cx - 150, cy + 140);
  await page.mouse.move(cx, cy + 140);
  await expect(page.locator('.mx-rubber')).toHaveText(/^\d+,\d{2} (m|km)$/);
  await page.mouse.click(cx + 150, cy + 140);
  await expect(page.locator('.vx-line')).toHaveCount(2);
  await expect(page.locator('.mx-edge')).toHaveCount(1);
  await expect(page.getByText('Nova linha', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Azimute (1 → 2)')).toBeVisible();
  const name = `Cerca ${Date.now().toString().slice(-5)}`;
  await page.getByLabel('Rótulo').fill(name);
  await shot(page, '80-linha-dois-cliques');
  await page.getByRole('button', { name: 'Salvar linha' }).click();
  await expect(page.getByText(new RegExp(`Linha ${name} salva`)).last()).toBeVisible();

  // Coordenadas do ponto 1 (UTM) para a próxima linha
  const e1 = num(await page.getByLabel('E (m) do ponto 1').inputValue());
  const n1 = num(await page.getByLabel('N (m) do ponto 1').inputValue());

  // ── Acrescentar um ponto no mapa (vira polilinha com trechos) ──
  await page.getByRole('button', { name: 'Acrescentar no mapa' }).click();
  await page.mouse.click(cx + 150, cy + 40);
  await page.keyboard.press('Enter');
  await expect(page.locator('.vx-line')).toHaveCount(3);
  await expect(page.getByRole('columnheader', { name: 'Trecho' })).toBeVisible();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText(new RegExp(`Linha ${name} salva`)).last()).toBeVisible();

  // ── Pelas coordenadas dos dois pontos: 50 m para leste do ponto 1 ──
  await page.getByRole('button', { name: 'Linha', exact: true }).click();
  await page.getByRole('menuitem', { name: /Digitar as coordenadas/ }).click();
  await expect(page.locator('.vx-line')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Tipo' }).click();
  await page.getByRole('option', { name: 'Alinhamento / medida' }).click();
  await page.getByLabel('E (m) do ponto 1').fill(fmt(e1));
  await page.getByLabel('N (m) do ponto 1').fill(fmt(n1 - 20));
  await page.getByLabel('E (m) do ponto 2').fill(fmt(e1 + 50));
  await page.getByLabel('N (m) do ponto 2').fill(fmt(n1 - 20));
  await page.getByLabel('N (m) do ponto 2').press('Enter');
  await expect(page.locator('.vx-line')).toHaveCount(2);
  // 50 m planos em UTM ≈ 50 m geodésicos (fator de escala perto de 1 na zona)
  await expect(page.getByText(/^50,0\d m$/).first()).toBeVisible();
  // Azimute geodésico (norte verdadeiro): difere do plano UTM pela convergência meridiana (~0,6° em Guarulhos)
  await expect(page.getByText(/^(89|90|91)°\d\d'/).first()).toBeVisible();
  await page.getByLabel('Rótulo').fill(`${name} medida`);
  await shot(page, '81-linha-coordenadas');
  await page.getByRole('button', { name: 'Salvar linha' }).click();
  await expect(page.getByText(new RegExp(`Linha ${name} medida salva`))).toBeVisible();

  // ── Camadas: grupo de linhas e seleção pela lista ──
  await page.getByRole('tab', { name: /Camadas/ }).click();
  await expect(page.getByText('Linhas', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: `Linha ${name}`, exact: true }).click();
  await expect(page.locator('.vx-line')).toHaveCount(3);
  await page.getByRole('button', { name: 'Arquivar' }).click();
  await expect(page.getByText(new RegExp(`Linha ${name} arquivada`))).toBeVisible();
  await shot(page, '82-linhas-camadas');
});
