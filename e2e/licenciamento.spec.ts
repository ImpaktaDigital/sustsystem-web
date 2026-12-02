import { expect, test, type Page } from '@playwright/test';

/** Parte 7 — licenciamento ambiental, com os dados do seed da API (senha Sust@2026). */
const PASSWORD = 'Sust@2026';
const SHOTS = process.env.E2E_SCREENSHOTS;
const unique = Date.now().toString().slice(-6);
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

test.describe.configure({ mode: 'serial' });

test('gestor conduz um processo de LO até a licença emitida', async ({ page }) => {
  test.setTimeout(120_000);
  await login(page, 'gestor@sustsystem.dev');
  await expect(page.getByText('Processos em andamento')).toBeVisible();

  // ── Abre o processo pela aba do empreendimento (órgão estadual sugerido pela UF) ──
  await page.getByRole('link', { name: 'Empreendimentos' }).first().click();
  await page.getByPlaceholder(/Buscar por nome/).fill('Guarulhos');
  await page.getByText('Unidade Fabril Guarulhos').first().click();
  await page.getByRole('tab', { name: /^Licenciamento/ }).click();
  await page.getByRole('button', { name: 'Novo processo' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Tipo de licença / ato' }).click();
  await page.getByRole('option', { name: /^LO — Licença de Operação$/ }).click();
  await expect(dialog.getByRole('textbox', { name: 'Órgão', exact: true })).toHaveValue(/^CETESB/);
  await dialog.getByLabel('Número do processo no órgão').fill(`E2E-${unique}`);
  await dialog.getByLabel('Prazo para concluir').fill(inDays(60));
  await expect(dialog.getByText(/Criar as etapas do roteiro padrão de LO/)).toBeVisible();
  await shot(page, 'lic-01-novo-processo');
  await dialog.getByRole('button', { name: 'Abrir processo' }).click();

  // ── Página do processo ──
  await expect(page.getByRole('heading', { name: /LO — Unidade Fabril Guarulhos/ })).toBeVisible();
  await expect(page.getByText('Em preparação').first()).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Etapas (0/8)' })).toBeVisible();

  // Conclui a primeira etapa e adiciona uma nova
  await page.getByRole('textbox', { name: 'Situação da etapa Levantamento de informações e documentos' }).click();
  await page.getByRole('option', { name: 'Concluída' }).click();
  await expect(page.getByRole('tab', { name: 'Etapas (1/8)' })).toBeVisible();
  await page.getByPlaceholder(/Nova etapa/).fill('Publicação do pedido em jornal');
  await page.getByRole('button', { name: 'Adicionar etapa' }).click();
  await expect(page.getByRole('tab', { name: 'Etapas (1/9)' })).toBeVisible();

  // Trâmites: protocolo (vira "Protocolado") e exigência (vira "Exigências do órgão")
  await page.getByRole('tab', { name: /^Trâmites/ }).click();
  await page.getByRole('button', { name: 'Registrar trâmite' }).click();
  let modal = page.getByRole('dialog', { name: 'Registrar trâmite' });
  await expect(modal.getByRole('textbox', { name: 'Atualizar a situação do processo para' })).toHaveValue('Protocolado / em análise');
  await modal.getByLabel('Nº do protocolo / ofício').fill(`PROT-${unique}`);
  await modal.getByLabel('Descrição').fill('Requerimento de LO protocolado no e-ambiente');
  await modal.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Protocolado / em análise').first()).toBeVisible();

  await page.getByRole('button', { name: 'Registrar trâmite' }).click();
  modal = page.getByRole('dialog', { name: 'Registrar trâmite' });
  await modal.getByRole('textbox', { name: 'Tipo', exact: true }).click();
  await page.getByRole('option', { name: 'Exigência do órgão' }).click();
  await modal.getByLabel('Descrição').fill('Apresentar a outorga de captação');
  await modal.getByLabel('Prazo para responder').fill(inDays(-1));
  await modal.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Exigências do órgão').first()).toBeVisible();
  await expect(page.getByText(/Exigência do órgão: responder até .* prazo vencido/)).toBeVisible(); // quadro de pendências
  await shot(page, 'lic-02-processo');

  // ── Licença emitida conclui o processo ──
  await page.getByRole('tab', { name: /^Licenças/ }).click();
  await page.getByRole('button', { name: 'Registrar licença emitida' }).click();
  modal = page.getByRole('dialog', { name: 'Registrar licença emitida' });
  await modal.getByRole('textbox', { name: 'Número', exact: true }).fill(`LO-${unique}`);
  await expect(modal.getByRole('textbox', { name: 'Tipo', exact: true })).toHaveValue(/^LO/);
  await modal.getByLabel('Emissão').fill(inDays(0));
  await modal.getByRole('button', { name: /^Usar .* \(10 anos, típico de LO\)$/ }).click();
  await expect(modal.getByText(/Requerer a renovação até/)).toBeVisible();
  await expect(modal.getByLabel('Concluir o processo (deferido)')).toBeChecked();
  await shot(page, 'lic-03-licenca');
  await modal.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Concluído (deferido)').first()).toBeVisible();
  await expect(page.getByRole('row', { name: new RegExp(`LO-${unique}`) })).toContainText('Vigente');

  // Aparece na lista geral de licenças
  await page.getByRole('link', { name: 'Licenciamento', exact: true }).first().click();
  await page.getByRole('tab', { name: 'Licenças' }).click();
  await page.getByPlaceholder(/Buscar por número/).fill(`LO-${unique}`);
  await page.getByRole('button', { name: `LO-${unique}` }).click();
  await expect(page.locator('.mantine-Drawer-content').getByRole('link', { name: 'Unidade Fabril Guarulhos', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/licenca=/);
  await shot(page, 'lic-04-licencas');
});

test('técnico consulta o licenciamento sem alterar', async ({ page }) => {
  await login(page, 'tecnico@sustsystem.dev');
  await page.getByRole('link', { name: 'Licenciamento', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Novo processo' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Órgãos e tipos de licença' })).toHaveCount(0);
});
