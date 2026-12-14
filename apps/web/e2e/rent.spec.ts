import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { IDEMPOTENCY_KEY_PATTERN } from '@rent-hub/contracts';

import { access, createBackend, memberAccount, mockApi } from './backend';
import type { Backend } from './backend';
import {
  DRAFT_CONTRACT_ID,
  SIGNED_CONTRACT_ID,
  TODAY,
  createContracts,
  mockContracts,
} from './contracts-backend';
import { SPACE_NAME, createPortfolio, mockPortfolio } from './portfolio-backend';
import type { Portfolio } from './portfolio-backend';
import { DEPOSIT_ID, LATE_RENT_ID, OPEN_RENT_ID, createRent, mockRent } from './rent-backend';
import type { Rent } from './rent-backend';
import { createDocuments, mockDocuments } from './documents-backend';
import { ALERT } from './fixtures';
import {
  PHONE,
  fitsTheScreen,
  next,
  openLink,
  panel,
  press,
  proceed,
  saveLetter,
} from './page-helpers';

const PAYMENTS_URL = /\/payments\/?$/;
const VIEW_URL = /\/payments\/view\/?\?id=/;
const CONTRACT_PATH = `/contracts/${SIGNED_CONTRACT_ID}`;
const NO_BREAK_SPACE = ' ';

// Amounts as the pages show them: the browser puts a no-break space before the euro sign.
function eur(text: string): string {
  return text.replaceAll(' €', `${NO_BREAK_SPACE}€`);
}

function status(page: Page): Locator {
  return page.locator('.form__status');
}

function sent(rent: Rent, method: string, path: string) {
  return rent.requests.filter((request) => request.method === method && request.path === path);
}

async function openRent(page: Page): Promise<void> {
  await page.goto(`/payments/view?id=${SIGNED_CONTRACT_ID}`);
  await expect(next(page)).toBeVisible();
}

test.describe('rent payments', () => {
  let backend: Backend;
  let portfolio: Portfolio;
  let rent: Rent;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();
    portfolio = createPortfolio();
    rent = createRent();

    await page.clock.setFixedTime(TODAY);
    await mockApi(page, backend);
    await mockPortfolio(page, portfolio);
    await mockContracts(page, createContracts(), portfolio);
    await mockRent(page, rent, portfolio);
  });

  test('reaches the list from the navigation and opens the rent of a contract', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('link', { name: 'Pagamentos' })
      .click();
    await page.waitForURL(PAYMENTS_URL);

    await expect(next(page)).toContainText('Há renda em atraso');
    await expect(next(page)).toContainText(eur('No total, estão em atraso 200,00 €.'));

    const row = page.getByRole('row', { name: SPACE_NAME });

    await expect(row).toContainText('Maria Santos');
    await expect(row).toContainText(eur('200,00 €'));
    await expect(row).toContainText(eur('650,00 €'));

    await openLink(page, SPACE_NAME, VIEW_URL);
    await expect(next(page)).toContainText('Há renda em atraso');
    await expect(next(page)).toContainText(
      eur('Faltam 200,00 €. A mais antiga é a de Novembro de 2026, que venceu a 08/11/2026.'),
    );

    const rents = panel(page, 'Rendas').locator('.records__item');

    await expect(rents).toHaveCount(3);
    await expect(rents.nth(0)).toContainText('Novembro de 2026');
    await expect(rents.nth(0)).toContainText(
      eur('Faltam 200,00 € de 450,00 €. Em atraso. Venceu a 08/11/2026.'),
    );
    await expect(rents.nth(1)).toContainText(eur('450,00 €. Vence a 08/12/2026.'));
    await expect(rents.nth(2)).toContainText(eur('Paga. 450,00 €.'));
    await expect(panel(page, 'Caução')).toContainText('A aplicação não guarda dinheiro');
  });

  test('records a receipt one question at a time with the oldest rent first', async ({ page }) => {
    await openRent(page);
    await press(page, 'Registar um recebimento');

    await expect(page.getByRole('heading', { name: 'Quanto recebeu e quando?' })).toBeFocused();
    await expect(page.getByText('Passo 1 de 3')).toBeVisible();
    await expect(page.getByLabel('Dia em que recebeu')).toHaveValue('2026-12-08');

    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator(ALERT)).toBeVisible();
    await expect(page.getByLabel('Valor recebido')).toHaveAttribute('aria-invalid', 'true');

    await page.getByLabel('Valor recebido').fill('700');
    await page.getByLabel('Como recebeu (opcional)').selectOption('mb_way');
    await proceed(page, eur('A que rendas se destinam os 700,00 €?'));

    await expect(page.getByLabel('Novembro de 2026')).toHaveValue('200,00');
    await expect(page.getByLabel('Dezembro de 2026')).toHaveValue('450,00');
    await expect(page.getByText(eur('Sobra: 50,00 €'))).toBeVisible();

    await page.getByLabel('Novembro de 2026').fill('300');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByLabel('Novembro de 2026')).toHaveAttribute('aria-invalid', 'true');

    await page.getByLabel('Novembro de 2026').fill('200');
    await proceed(page, 'Está tudo certo?');
    await expect(page.locator('.preview')).toContainText(eur('200,00 € (fica paga)'));

    expect(sent(rent, 'POST', `${CONTRACT_PATH}/rent-receipts`)).toHaveLength(0);

    await press(page, 'Guardar recebimento');
    await expect(status(page)).toHaveText('Recebimento guardado.');

    const [request] = sent(rent, 'POST', `${CONTRACT_PATH}/rent-receipts`);

    expect(request?.key).toMatch(IDEMPOTENCY_KEY_PATTERN);
    expect(request?.body).toEqual({
      allocations: [
        { amount: 20_000, expectedRentId: LATE_RENT_ID },
        { amount: 45_000, expectedRentId: OPEN_RENT_ID },
      ],
      amount: 70_000,
      method: 'mb_way',
      note: null,
      receivedDate: '2026-12-08',
    });
    await expect(next(page)).toContainText('Está tudo pago');
    await expect(next(page)).toContainText(
      eur('Recebido e ainda não atribuído a nenhuma renda: 50,00 €.'),
    );
  });

  test('keeps the answers and shows the error when saving a receipt fails', async ({ page }) => {
    await openRent(page);
    await press(page, 'Registar um recebimento');
    await page.getByLabel('Valor recebido').fill('200');
    await proceed(page, eur('A que rendas se destinam os 200,00 €?'));
    await proceed(page, 'Está tudo certo?');

    rent.failNext = { code: 'RENT_CHANGED', status: 409 };

    await press(page, 'Guardar recebimento');
    await expect(page.locator(ALERT)).toContainText(
      'Os registos deste contrato mudaram entretanto.',
    );

    await press(page, 'Guardar recebimento');
    await expect(status(page)).toHaveText('Recebimento guardado.');

    const requests = sent(rent, 'POST', `${CONTRACT_PATH}/rent-receipts`);

    // The second attempt repeats the same request, so it carries the same key.
    expect(requests).toHaveLength(2);
    expect(requests[1]?.key).toBe(requests[0]?.key);
  });

  test('corrects a receipt, takes it off the rents, and deletes it', async ({ page }) => {
    await openRent(page);

    const receipts = panel(page, 'Recebimentos');
    const november = receipts.locator('.records__item', {
      hasText: '10/11/2026',
    });

    await expect(november).toContainText(eur('Paga: Novembro de 2026 (250,00 €).'));
    await expect(november.getByRole('button', { name: 'Apagar recebimento' })).toHaveCount(0);

    await november.getByRole('button', { name: 'Corrigir recebimento' }).click();
    await expect(page.getByLabel('Valor recebido')).toHaveValue('250,00');
    await page.getByLabel('Valor recebido').fill('100');
    await proceed(page, eur('A que rendas se destinam os 100,00 €?'));

    // The rents it already pays are kept for review, never redistributed in silence.
    await expect(page.getByLabel('Novembro de 2026')).toHaveValue('250,00');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator(ALERT)).toContainText(
      'Os valores somam mais do que o valor recebido.',
    );

    await page.getByLabel('Novembro de 2026').fill('100');
    await proceed(page, 'Está tudo certo?');
    await press(page, 'Guardar recebimento');
    await expect(status(page)).toHaveText('Recebimento corrigido.');
    await expect(november).toContainText(eur('10/11/2026: 100,00 €'));

    await november.getByRole('button', { name: 'Retirar das rendas' }).click();

    const dialog = page.getByRole('dialog');

    await expect(dialog).toContainText('Essas rendas voltam a ficar por pagar');
    await dialog.getByRole('button', { name: 'Retirar das rendas' }).click();
    await expect(status(page)).toContainText('Recebimento retirado das rendas.');
    await expect(november).toContainText(eur('Por atribuir: 100,00 €.'));

    await november.getByRole('button', { name: 'Apagar recebimento' }).click();
    await dialog.getByRole('button', { name: 'Apagar recebimento' }).click();
    await expect(status(page)).toHaveText('Recebimento apagado.');
    await expect(november).toHaveCount(0);
  });

  test('creates the rents of the contract after showing them', async ({ page }) => {
    rent.partialFirst = true;

    await openRent(page);
    await press(page, 'Criar as rendas do contrato de uma vez');

    await expect(page.getByLabel('Valor de cada renda')).toHaveValue('450,00');
    await expect(page.getByLabel('Todos os meses')).toBeChecked();
    await proceed(page, 'Em que dia vence a renda?');

    await page.getByLabel('Dia do mês em que a renda vence').fill('40');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator(ALERT)).toBeVisible();

    await page.getByLabel('Dia do mês em que a renda vence').fill('8');
    await proceed(page, 'Confira as rendas antes de as criar');

    const form = panel(page, 'Confira as rendas antes de as criar');

    await expect(form).toContainText('Rendas que vão ser criadas: 9.');
    await expect(form).toContainText(
      eur('Janeiro de 2026: 450,00 €. Vence a 08/01/2026. Período incompleto.'),
    );
    await expect(form).toContainText('Outubro de 2026: já tem renda.');

    await page.getByLabel('Valor combinado para o primeiro período (opcional)').fill('225');
    await expect(form).toContainText(eur('Janeiro de 2026: 225,00 €.'));

    expect(sent(rent, 'POST', `${CONTRACT_PATH}/rent/schedule`)).toHaveLength(0);

    await press(page, 'Criar as rendas');
    await expect(status(page)).toHaveText('Rendas criadas: 9.');

    const [request] = sent(rent, 'POST', `${CONTRACT_PATH}/rent/schedule`);

    expect(request?.body).toEqual({
      amount: 45_000,
      automatic: true,
      dueDay: 8,
      dueMonth: 1,
      dueWeekday: null,
      firstPeriodAmount: 22_500,
      frequency: 'monthly',
      lastPeriodAmount: null,
    });
    await expect(panel(page, 'Rendas').locator('.records__item')).toHaveCount(12);

    await press(page, 'Deixar de criar rendas ao confirmar uma renovação');
    await expect(status(page)).toHaveText('As renovações deixam de criar rendas.');
  });

  test('adds a rent by hand, records a discount, and deletes a rent', async ({ page }) => {
    await openRent(page);
    await press(page, 'Acrescentar uma renda');

    await page.getByLabel('Primeiro dia a que a renda diz respeito').fill('2026-12-01');
    await page.getByLabel('Último dia a que a renda diz respeito').fill('2026-12-31');
    await page.getByLabel('Dia em que vence').fill('2026-12-08');
    await press(page, 'Guardar');
    await expect(page.locator(ALERT)).toContainText(
      'Este contrato já tem uma renda para este período.',
    );

    await page.getByLabel('Primeiro dia a que a renda diz respeito').fill('2026-09-01');
    await page.getByLabel('Último dia a que a renda diz respeito').fill('2026-09-15');
    await page.getByLabel('Valor da renda').fill('225');
    await press(page, 'Guardar');
    await expect(status(page)).toHaveText('Renda acrescentada.');

    const rents = panel(page, 'Rendas');

    await expect(rents).toContainText('01/09/2026 a 15/09/2026');

    await rents.getByRole('button', { name: 'Ver Novembro de 2026' }).click();
    await expect(rents).toContainText(eur('Recebido a 10/11/2026: 250,00 €'));
    await press(page, 'Registar um desconto');

    await page.getByLabel('Valor do desconto').fill('300');
    await press(page, 'Guardar desconto');
    await expect(page.getByLabel('Valor do desconto')).toHaveAttribute('aria-invalid', 'true');

    await page.getByLabel('Valor do desconto').fill('50');
    await page.getByLabel('Porque combinaram este desconto?').fill('Obras no prédio');
    await press(page, 'Guardar desconto');
    await expect(status(page)).toHaveText('Desconto registado.');

    const [reduction] = sent(rent, 'POST', `/expected-rents/${LATE_RENT_ID}/reductions`);

    expect(reduction?.key).toMatch(IDEMPOTENCY_KEY_PATTERN);

    await rents.getByRole('button', { name: 'Ver Novembro de 2026' }).click();
    await expect(rents).toContainText(eur('Desconto de 50,00 €: Obras no prédio'));
    await press(page, 'Apagar renda');

    const dialog = page.getByRole('dialog');

    await dialog.getByRole('button', { name: 'Apagar renda' }).click();
    await expect(dialog.locator(ALERT)).toContainText('Esta renda tem recebimentos ou descontos.');
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    await press(page, 'Retirar desconto');
    await dialog.getByRole('button', { name: 'Retirar desconto' }).click();
    await expect(status(page)).toHaveText('Desconto retirado.');

    await rents.getByRole('button', { name: 'Ver Dezembro de 2026' }).click();
    await press(page, 'Apagar renda');
    await dialog.getByRole('button', { name: 'Apagar renda' }).click();
    await expect(status(page)).toHaveText('Renda apagada.');
    await expect(panel(page, 'Períodos com renda apagada')).toContainText('Dezembro de 2026');
  });

  test('asks for confirmation before the deposit balance goes below zero', async ({ page }) => {
    await openRent(page);
    await press(page, 'Registar caução');

    await page.getByLabel('Descontei da caução').check();
    await page.getByLabel('Valor', { exact: true }).fill('950');
    await press(page, 'Guardar registo');
    await expect(page.getByLabel('Explicação')).toHaveAttribute('aria-invalid', 'true');

    await page.getByLabel('Explicação').fill('Pintura das paredes');
    await press(page, 'Guardar registo');
    await expect(page.locator(ALERT)).toContainText(eur('O saldo registado da caução é 900,00 €.'));
    await expect(page.locator(ALERT)).toContainText('Confirme se é mesmo assim.');

    await press(page, 'Guardar mesmo assim');
    await expect(status(page)).toHaveText('Registo de caução guardado.');

    const requests = sent(rent, 'POST', `${CONTRACT_PATH}/deposit-movements`);

    expect(requests).toHaveLength(2);
    expect(requests[0]?.body).not.toHaveProperty('confirmedBalance');
    expect(requests[1]?.body).toMatchObject({
      amount: 95_000,
      confirmedBalance: -5000,
      kind: 'deducted',
    });
    expect(requests[1]?.key).not.toBe(requests[0]?.key);

    const deposit = panel(page, 'Caução');

    await expect(deposit).toContainText('Pintura das paredes');

    await deposit.getByRole('button', { name: 'Apagar registo 01/01/2026' }).click();

    const dialog = page.getByRole('dialog');

    await dialog.getByRole('button', { name: 'Apagar registo' }).click();
    await expect(dialog).toContainText('Confirme se é mesmo assim.');
    await dialog.getByRole('button', { name: 'Apagar mesmo assim' }).click();
    await expect(status(page)).toHaveText('Registo de caução apagado.');
    expect(
      rent.requests.some(
        (request) =>
          request.method === 'DELETE' && request.path === `/deposit-movements/${DEPOSIT_ID}`,
      ),
    ).toBe(true);
    expect(rent.movements).toHaveLength(1);
  });

  test('proposes a new rent, shows what changes, and applies it', async ({ page }) => {
    await openRent(page);
    await press(page, 'Propor nova renda');

    await page.getByLabel('Nova renda', { exact: true }).fill('500');
    await page.getByLabel('Primeiro dia com a nova renda').fill('2026-11-01');
    await press(page, 'Guardar proposta');
    await expect(status(page)).toContainText('Nenhuma renda mudou.');

    const changes = panel(page, 'Alterações da renda');

    await expect(changes).toContainText(eur('500,00 € a partir de 01/11/2026'));
    await expect(changes.locator('.badge')).toHaveText('Proposta');
    await expect(panel(page, 'Rendas')).toContainText(eur('450,00 €. Vence a 08/12/2026.'));

    await press(page, 'Ver o que muda e aplicar');

    const preview = panel(page, 'Confira o que muda antes de aplicar');

    await expect(preview).toContainText(
      eur('A renda passa de 450,00 € para 500,00 € a partir de 01/11/2026.'),
    );
    await expect(preview).toContainText(eur('Dezembro de 2026: 450,00 € → 500,00 €'));
    await expect(preview).toContainText(
      eur('Novembro de 2026: 450,00 €. Já tem recebimentos ou descontos.'),
    );

    await press(page, 'Aplicar nova renda');
    await expect(status(page)).toHaveText('Nova renda aplicada.');
    await expect(changes.locator('.badge')).toHaveText('Aplicada');
    await expect(panel(page, 'Rendas')).toContainText(eur('500,00 €. Vence a 08/12/2026.'));
    await expect(page.getByRole('button', { name: 'Ver o que muda e aplicar' })).toHaveCount(0);
  });

  test('asks for the letter of a rent change and keeps it with that change', async ({ page }) => {
    await mockDocuments(page, createDocuments());
    await openRent(page);
    await press(page, 'Propor nova renda');
    await page.getByLabel('Nova renda', { exact: true }).fill('500');
    await page.getByLabel('Primeiro dia com a nova renda').fill('2027-01-01');
    await page.getByLabel(/^Dia em que avisou o inquilino/).fill('2026-12-01');
    await press(page, 'Guardar proposta');

    await expect(page.getByText('Quer guardar a carta que enviou?')).toBeVisible();

    await next(page).getByRole('link', { name: 'Guardar a carta' }).click();
    await page.waitForURL(/letterType=rent_change&rentChangeId=/);
    await saveLetter(page);
    await page.getByRole('link', { name: 'Voltar à renda do contrato' }).click();
    await page.waitForURL(VIEW_URL);

    const changes = panel(page, 'Alterações da renda');

    await expect(changes).toContainText('Carta da nova renda');
    await expect(changes.getByRole('button', { name: /^Descarregar/ })).toBeVisible();
    await expect(changes.getByRole('link', { name: /^Guardar a carta/ })).toHaveCount(0);

    // A change without a letter, whose tenant was not told yet, only offers the button.
    await press(page, 'Propor nova renda');
    await page.getByLabel('Nova renda', { exact: true }).fill('550');
    await page.getByLabel('Primeiro dia com a nova renda').fill('2028-01-01');
    await press(page, 'Guardar proposta');

    await expect(page.getByText('Quer guardar a carta que enviou?')).toHaveCount(0);
    await expect(
      changes.getByRole('link', {
        name: eur('Guardar a carta: 550,00 € a partir de 01/01/2028'),
      }),
    ).toBeVisible();
  });

  test('cancels a proposal and allows a deleted period again', async ({ page }) => {
    rent.changes.push({
      effectiveDate: '2027-01-01',
      id: 'change-1',
      newAmount: 48_000,
      note: null,
      noticeSentDate: '2026-11-15',
      previousAmount: null,
      status: 'proposed',
    });
    rent.suppressedPeriods.push({
      endDate: '2026-09-30',
      startDate: '2026-09-01',
    });

    await openRent(page);

    const changes = panel(page, 'Alterações da renda');
    const dialog = page.getByRole('dialog');

    await expect(changes).toContainText('Aviso enviado a 15/11/2026.');
    await press(page, 'Cancelar proposta');
    await dialog.getByRole('button', { name: 'Cancelar proposta' }).click();
    await expect(status(page)).toHaveText('Proposta cancelada.');
    await expect(changes.locator('.badge')).toHaveText('Cancelada');

    const held = panel(page, 'Períodos com renda apagada');

    await expect(held).toContainText('Setembro de 2026');
    await held
      .getByRole('button', {
        name: 'Voltar a permitir o período Setembro de 2026',
      })
      .click();
    await expect(dialog).toContainText('A renda apagada não volta');
    await dialog.getByRole('button', { name: 'Voltar a permitir o período' }).click();
    await expect(status(page)).toHaveText('Já pode criar uma renda para esse período.');
    await expect(held).toHaveCount(0);
  });

  test('shows the history of changes when asked', async ({ page }) => {
    await openRent(page);
    await press(page, 'Ver o histórico de alterações');

    await expect(panel(page, 'Outras ações')).toContainText(
      eur('05/10/2026: Recebimento, registo novo (450,00 €)'),
    );
  });

  test('lets a viewer read without offering changes', async ({ page }) => {
    backend.accounts = [memberAccount(access('viewer'))];

    await openRent(page);

    await expect(next(page)).toContainText('Há renda em atraso');
    await expect(page.getByRole('button', { name: 'Registar um recebimento' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Registar caução' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Ver Novembro de 2026' }).click();
    await expect(panel(page, 'Rendas')).toContainText(eur('Recebido a 10/11/2026: 250,00 €'));
    await expect(page.getByRole('button', { name: 'Apagar renda' })).toHaveCount(0);
  });

  test('explains that a contract that is not signed has no rent', async ({ page }) => {
    await page.goto(`/payments/view?id=${DRAFT_CONTRACT_ID}`);

    await expect(page.locator(ALERT)).toHaveText('Só um contrato assinado tem rendas e caução.');
    await expect(page.getByRole('link', { name: 'Voltar à lista de pagamentos' })).toBeVisible();
  });

  test('fits a phone screen', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openRent(page);
    await page.getByRole('button', { name: 'Ver Novembro de 2026' }).click();

    expect(await fitsTheScreen(page)).toBe(true);

    await press(page, 'Registar um recebimento');
    await page.getByLabel('Valor recebido').fill('200');
    await proceed(page, eur('A que rendas se destinam os 200,00 €?'));

    expect(await fitsTheScreen(page)).toBe(true);
  });
});
