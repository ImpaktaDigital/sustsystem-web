import { expect, test, type Page } from '@playwright/test';

/** Fase 8B — tarefas, sino de notificações, agenda e preferências (seed da API, senha Sust@2026). */
const PASSWORD = 'Sust@2026';
const SHOTS = process.env.E2E_SCREENSHOTS;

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

test('gestor atribui tarefa; engenheira recebe no sino, abre, conclui e organiza as notificações', async ({ page }) => {
  test.setTimeout(120_000);
  const title = `Conferir condicionantes ${Date.now().toString().slice(-6)}`;
  const today = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

  // ── Gestor cria a tarefa ──
  await login(page, 'gestor@sustsystem.dev');
  await expect(page.getByText('Meus prazos')).toBeVisible();
  await page.getByRole('link', { name: 'Tarefas', exact: true }).click();
  await page.getByRole('button', { name: 'Nova tarefa' }).click();
  const modal = page.getByRole('dialog', { name: 'Nova tarefa' });
  await modal.getByLabel('O que fazer').fill(title);
  await modal.getByLabel('Prazo').fill(today);
  await modal.getByRole('textbox', { name: 'Responsável' }).click();
  await page.getByRole('option', { name: /Engenheira|Beatriz/ }).first().click();
  await modal.getByText('Alta', { exact: true }).click();
  await modal.getByRole('button', { name: 'Criar tarefa' }).click();
  await expect(page.getByText('Tarefa criada').last()).toBeVisible();
  await page.getByRole('switch', { name: /Somente atribuídas a mim/ }).uncheck({ force: true }).catch(() => undefined);
  await page.getByRole('tab', { name: /Hoje/ }).click();
  const row = page.locator('.task-row', { hasText: title });
  await expect(row).toBeVisible();
  await expect(row.getByText('Alta')).toBeVisible();
  await expect(row.getByText('vence hoje')).toBeVisible();
  await shot(page, 'tarefas-gestor');

  await page.getByRole('button', { name: 'Menu do usuário' }).click();
  await page.getByRole('menuitem', { name: 'Sair' }).click();

  // ── Engenheira recebe no sino ──
  await login(page, 'engenheira@sustsystem.dev');
  const bell = page.getByRole('button', { name: /^Notificações \(\d+ não lidas\)$/ });
  await expect(bell).toBeVisible();
  await bell.click();
  const item = page.getByRole('button', { name: new RegExp(`atribuiu a você: "${title}"`) });
  await expect(item).toBeVisible();
  await shot(page, 'sino');
  await item.click();
  await expect(page).toHaveURL(/\/tarefas\?tarefa=/);
  const edit = page.getByRole('dialog', { name: 'Tarefa' });
  await expect(edit.getByLabel('O que fazer')).toHaveValue(title);
  await expect(edit.getByText(/Criada por/)).toBeVisible();
  await edit.getByRole('button', { name: 'Fechar' }).click();

  // ── Conclui pela lista ──
  await page.getByRole('checkbox', { name: `Concluir ${title}` }).click();
  await expect(page.locator('.task-row', { hasText: title })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Concluídas' }).click();
  await expect(page.locator('.task-row', { hasText: title })).toBeVisible();

  // ── Agenda ──
  await page.getByRole('link', { name: 'Agenda', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Agenda' })).toBeVisible();
  await expect(page.getByText('Vencidos', { exact: true }).first()).toBeVisible();
  await shot(page, 'agenda-lista');
  await page.locator('label', { hasText: 'Mês' }).click();
  await expect(page.locator('.month-cell[data-today]')).toHaveCount(1);
  await shot(page, 'agenda-mes');

  // ── Central: marcar todas como lidas e preferências ──
  await page.goto('/notificacoes');
  await expect(page.getByRole('heading', { name: 'Notificações', exact: true })).toBeVisible();
  // Abrir o aviso já o marcou como lido; se restarem outros (execuções anteriores), marca todos.
  const markAll = page.getByRole('button', { name: 'Marcar todas como lidas' });
  if (await markAll.isEnabled()) await markAll.click();
  await expect(page.getByText('Tudo em dia: nenhuma notificação não lida.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Notificações', exact: true })).toBeVisible();
  await page.locator('label', { hasText: 'Histórico' }).click();
  await expect(page.getByRole('button', { name: new RegExp(`atribuiu a você: "${title}"`) })).toBeVisible();

  const digest = page.getByRole('switch', { name: 'Resumo diário por e-mail' });
  const before = await digest.isChecked();
  await page.locator('label', { hasText: 'Resumo diário por e-mail' }).click();
  await expect(page.getByText('Preferências salvas').last()).toBeVisible();
  await expect(digest).toBeChecked({ checked: !before });
  await page.locator('label', { hasText: 'Resumo diário por e-mail' }).click();
  await expect(digest).toBeChecked({ checked: before });
  await shot(page, 'central');
});
