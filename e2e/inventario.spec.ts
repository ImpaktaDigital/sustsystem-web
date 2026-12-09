import { expect, test, type Page } from '@playwright/test';

/** Fase 8D — inventário florestal: criação, importação de planilha, lançamento rápido, equação, estatística e relatório (seed da API). */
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

const CSV = [
  'parcela;numero;especie;cap;altura;condicao',
  'P01;1;Cenostigma pyramidale;32+18;6,5;viva',
  'P01;2;jurema-preta;25;5;viva',
  'P01;3;Commiphora leptophloeos;60;7;viva',
  'P01;4;;20;4;morta',
  'P02;1;Cenostigma pyramidale;40;6;viva',
  'P02;2;Aspidosperma pyrifolium;28;5,5;viva',
  'P02;3;Cenostigma pyramidale;22+15+12;5;viva',
  'P03;1;Myracrodruon urundeuva;55;8;viva',
  'P03;2;Cenostigma pyramidale;30;5;viva',
  'P03;3;Pau-de-colher;18;3,5;viva',
].join('\n');

test('engenheira cria inventário, importa planilha, lança árvore e emite o relatório', async ({ page }) => {
  test.setTimeout(180_000);
  const title = `Supressão Gleba A ${Date.now().toString().slice(-6)}`;
  await login(page, 'engenheira@sustsystem.dev');
  await page.getByRole('link', { name: 'Inventário florestal' }).click();
  await expect(page.getByRole('heading', { name: 'Inventário florestal' })).toBeVisible();

  await page.getByRole('button', { name: 'Novo inventário' }).click();
  const modal = page.getByRole('dialog', { name: 'Novo inventário florestal' });
  await modal.getByRole('textbox', { name: 'Empreendimento' }).click();
  await page.getByRole('option').first().click();
  await modal.getByLabel('Título').fill(title);
  await modal.getByRole('textbox', { name: 'Largura (m)' }).fill('20');
  await modal.getByRole('textbox', { name: 'Comprimento (m)' }).fill('25');
  await modal.getByRole('textbox', { name: 'Área da população (ha)' }).fill('12,5');
  await modal.getByRole('textbox', { name: 'UF' }).fill('CE');
  await page.getByRole('option', { name: 'CE', exact: true }).click();
  await expect(modal.getByText(/confira o termo de referência da SEMACE/)).toBeVisible();
  await expect(modal.getByRole('textbox', { name: 'Probabilidade' })).toHaveValue('95%');
  await shot(page, 'inv-01-novo');
  await modal.getByRole('button', { name: 'Criar inventário' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('Comece pelas parcelas')).toBeVisible();

  // ── Importação ──
  await page.getByRole('tab', { name: 'Parcelas e árvores' }).click();
  await page.getByRole('button', { name: 'Importar planilha' }).click();
  const imp = page.getByRole('dialog', { name: 'Importar planilha de campo' });
  await imp.locator('textarea').fill(CSV);
  await imp.getByRole('button', { name: 'Importar', exact: true }).click();
  await expect(imp.getByText(/10 árvores importadas, 3 parcelas criadas/)).toBeVisible();
  await imp.getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByText('Parcelas (3)')).toBeVisible();

  // ── Lançamento rápido na P01 ──
  await page.locator('.plot-row', { hasText: 'P01' }).click();
  await expect(page.getByText('Árvores da parcela P01')).toBeVisible();
  await page.getByRole('textbox', { name: 'Espécie' }).fill('catingueira');
  await page.getByRole('option', { name: /Cenostigma/ }).first().click();
  await page.getByRole('textbox', { name: /CAP \(cm\)/ }).fill('35 + 20');
  await expect(page.getByText(/2 fustes → diâmetro equivalente/)).toBeVisible();
  await page.getByRole('textbox', { name: 'Altura (m)' }).fill('6');
  await page.getByRole('button', { name: 'Lançar' }).click();
  await expect(page.locator('.trees-card tbody tr')).toHaveCount(5);
  await shot(page, 'inv-02-parcelas');

  // ── Equação de volume em Configurações ──
  await page.getByRole('tab', { name: 'Configurações' }).click();
  await page.getByRole('textbox', { name: 'Fator de forma (f)' }).fill('0,9');
  await page.getByLabel('Fonte da equação').fill('Fator de forma 0,9 — termo de referência do órgão (teste)');
  await page.getByRole('textbox', { name: 'Fator de empilhamento (st/m³)' }).fill('1,5');
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(page.getByText('Configurações salvas')).toBeVisible();

  // ── Resultados ──
  await page.getByRole('tab', { name: 'Resumo' }).click();
  await expect(page.getByText(/Erro de amostragem de/)).toBeVisible();
  await expect(page.getByText('Volume total')).toBeVisible();
  await expect(page.getByText(/m³\/ha · [\d.,]+ st/)).toBeVisible();
  await expect(page.getByText(/ameaçadas \(\d+\)/)).toBeVisible();
  await shot(page, 'inv-03-resumo');

  await page.getByRole('tab', { name: 'Estatística' }).click();
  await expect(page.getByText('Coeficiente de variação (CV)')).toBeVisible();
  await expect(page.getByText('Estimativa mínima confiável')).toBeVisible();
  await shot(page, 'inv-04-estatistica');

  await page.getByRole('tab', { name: 'Espécies' }).click();
  await expect(page.getByRole('cell', { name: /Cenostigma pyramidale/ }).first()).toBeVisible();
  await expect(page.getByText('Produtos por grupo de uso')).toBeVisible();
  await shot(page, 'inv-05-especies');

  await page.getByRole('tab', { name: 'Gráficos' }).click();
  await expect(page.getByText('Distribuição diamétrica')).toBeVisible();
  await page.locator('label', { hasText: 'Tabela' }).first().click();
  await expect(page.getByRole('columnheader', { name: 'Classe (cm)' })).toBeVisible();
  await shot(page, 'inv-06-graficos');

  await page.getByRole('tab', { name: 'Relatório' }).click();
  await expect(page.getByText('1. Metodologia')).toBeVisible();
  await expect(page.getByText(/Fonte: Fator de forma 0,9/)).toBeVisible();
  await shot(page, 'inv-07-relatorio');
});

test('técnico de campo vê inventários, sem criar nem configurar', async ({ page }) => {
  await login(page, 'tecnico@sustsystem.dev');
  await page.getByRole('link', { name: 'Inventário florestal' }).click();
  await expect(page.getByRole('heading', { name: 'Inventário florestal' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo inventário' })).toHaveCount(0);
});
