import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { access, createBackend, mockApi } from './backend';
import type { Backend } from './backend';
import { TODAY, createContracts, mockContracts } from './contracts-backend';
import { createDocuments, mockDocuments } from './documents-backend';
import type { Documents } from './documents-backend';
import {
  INSURANCE_ID,
  REPAIR_ID,
  createExpenses,
  mockExpenses,
} from './expenses-backend';
import type { Expenses } from './expenses-backend';
import {
  ARCHIVED_PROPERTY_ID,
  PROPERTY_ID,
  createPortfolio,
  mockPortfolio,
} from './portfolio-backend';

const ALERT = '.notice[role=alert]';
const EXPENSES_URL = /\/expenses\/?$/;
const NEW_URL = /\/expenses\/new\/?/;
const EDIT_URL = /\/expenses\/edit\/?\?id=/;
const NEW_DOCUMENT_URL = /\/documents\/new\/?\?recordType=expense/;
const PHONE = { height: 800, width: 390 };
const PROPERTY_QUESTION = 'Com que imóvel foi a despesa?';
const CATEGORY_QUESTION = 'Que tipo de despesa foi?';
const DETAILS_QUESTION = 'Quanto foi e em que data?';
const RECORD = 'Registar uma despesa';
const LIST_PATH = '/accounts/own/expenses';

function next(page: Page): Locator {
  return page.locator('.next');
}

function status(page: Page): Locator {
  // The page's own status comes first; the documents panel has another.
  return page.locator('.form__status').first();
}

function listed(page: Page): Locator {
  return page.locator('.panel', {
    has: page.getByRole('heading', { name: 'Despesas registadas' }),
  });
}

function month(page: Page, title: RegExp): Locator {
  return page.locator('.group', {
    has: page.getByRole('heading', { name: title }),
  });
}

function changes(expenses: Expenses, method: string) {
  return expenses.requests.filter((request) => request.method === method);
}

async function proceed(page: Page, question: string): Promise<void> {
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: question })).toBeFocused();
}

test.describe('expenses', () => {
  let backend: Backend;
  let documents: Documents;
  let expenses: Expenses;

  test.beforeEach(async ({ page }) => {
    const portfolio = createPortfolio();

    backend = createBackend();
    documents = createDocuments();
    expenses = createExpenses();

    await page.clock.setFixedTime(TODAY);
    await mockApi(page, backend);
    await mockPortfolio(page, portfolio);
    await mockContracts(page, createContracts(), portfolio);
    await mockDocuments(page, documents);
    await mockExpenses(page, expenses);
  });

  test('reaches the list from the navigation and shows this year by month', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('link', { name: 'Despesas' })
      .click();
    await page.waitForURL(EXPENSES_URL);

    await expect(next(page)).toContainText('Teve uma despesa com um imóvel?');
    await expect(page.getByLabel('Período')).toHaveValue('2026');

    await expect(listed(page)).toContainText(
      /Registou 3 despesas, no total de 852,60\s€\./,
    );

    await expect(listed(page).locator('.preview div')).toHaveText([
      /Manutenção e reparações480,00\s€/,
      /Seguros310,00\s€/,
      /Condomínio62,60\s€/,
    ]);

    await expect(
      month(page, /Dezembro de 2026 · 480,00\s€/).locator('.records__item'),
    ).toHaveText([
      /Manutenção e reparações · 480,00\s€.*Apartamento da Baixa\. 02\/12\/2026\. Canalizador, fuga na cozinha/,
    ]);

    await expect(
      month(page, /Novembro de 2026 · 372,60\s€/).locator('.records__item'),
    ).toHaveText([
      /Condomínio · 62,60\s€.*Apartamento da Baixa\. 15\/11\/2026\./,
      /Seguros · 310,00\s€.*Garagem antiga\. 03\/11\/2026\. Seguro anual/,
    ]);

    expect(expenses.requests.at(-1)).toMatchObject({
      path: LIST_PATH,
      query: '?from=2026-01-01&to=2026-12-31',
    });
  });

  test('narrows the list by period, property, and type', async ({ page }) => {
    await page.goto('/expenses');
    await page.getByLabel('Período').selectOption('2025');

    await expect(listed(page)).toContainText(
      /Registou 1 despesa, no total de 890,00\s€\./,
    );
    await expect(month(page, /Maio de 2025/)).toContainText('IMI');

    await page.getByLabel('Período').selectOption({ label: 'Desde sempre' });

    await expect(listed(page).locator('.records__item')).toHaveCount(4);

    await page.getByLabel('Imóvel').selectOption({ label: 'Garagem antiga' });

    await expect(listed(page).locator('.records__item')).toHaveText([
      /Seguros/,
    ]);

    await page
      .getByLabel('Tipo de despesa')
      .selectOption({ label: 'Impostos e taxas' });

    await expect(listed(page).locator('.notice')).toHaveText(
      'Não há despesas com estas escolhas. Experimente outro período.',
    );
    await expect(listed(page).locator('.preview')).toHaveCount(0);

    expect(expenses.requests.at(-1)).toMatchObject({
      path: LIST_PATH,
      query: `?category=taxes&propertyId=${ARCHIVED_PROPERTY_ID}`,
    });
  });

  test('records an expense in three steps', async ({ page }) => {
    await page.goto('/expenses');
    await next(page).getByRole('link', { name: RECORD }).click();
    await page.waitForURL(NEW_URL);

    await expect(page.locator('.steps')).toHaveText('Passo 1 de 3');
    await expect(
      page.getByRole('heading', { name: PROPERTY_QUESTION }),
    ).toBeFocused();
    // An archived property accepts no new expense, so it is not offered.
    await expect(page.getByLabel('Imóvel').locator('option')).toHaveText([
      'Apartamento da Baixa',
    ]);

    await proceed(page, CATEGORY_QUESTION);
    await page.getByLabel('Seguros').check();
    await proceed(page, DETAILS_QUESTION);

    await expect(page.getByLabel('Data da despesa')).toHaveValue('2026-12-08');

    await page.getByRole('button', { name: RECORD }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'Verifique os campos assinalados e tente novamente.',
    );
    await expect(page.getByLabel('Valor da despesa')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(changes(expenses, 'POST')).toHaveLength(0);

    await page.getByLabel('Valor da despesa').fill('123,45');
    await page.getByLabel('Data da despesa').fill('2026-10-20');
    await page.getByLabel('Descrição (opcional)').fill('  Seguro da casa ');
    await page.getByRole('button', { name: RECORD }).click();

    await expect(
      page.getByRole('heading', { name: 'A despesa foi registada.' }),
    ).toBeVisible();
    await expect(page.locator('.panel').first()).toContainText(
      /Seguros · 123,45\s€\. Apartamento da Baixa\. 20\/10\/2026\./,
    );

    const [recorded] = changes(expenses, 'POST');

    expect(recorded).toMatchObject({
      body: {
        amount: 12_345,
        category: 'insurance',
        description: 'Seguro da casa',
        expenseDate: '2026-10-20',
      },
      path: `/accounts/own/properties/${PROPERTY_ID}/expenses`,
    });
    expect(recorded.key).toMatch(/^[0-9a-f]{32}$/);

    await page
      .getByRole('link', { name: 'Voltar às despesas' })
      .first()
      .click();
    await page.waitForURL(EXPENSES_URL);

    await expect(month(page, /Outubro de 2026/)).toContainText(
      'Seguro da casa',
    );
  });

  test('goes back without losing answers and refuses a value that is too high', async ({
    page,
  }) => {
    await page.goto('/expenses/new');
    await proceed(page, CATEGORY_QUESTION);
    await page.getByLabel('Condomínio').check();
    await proceed(page, DETAILS_QUESTION);
    await page.getByLabel('Valor da despesa').fill('1000000,01');
    await page.getByRole('button', { name: RECORD }).click();

    await expect(page.locator('.field__error')).toHaveText(
      /O valor é demasiado alto\. O máximo é 1\s?000\s?000,00\s€\./,
    );

    await page.getByRole('button', { name: 'Voltar atrás' }).click();

    await expect(page.getByLabel('Condomínio')).toBeChecked();

    await proceed(page, DETAILS_QUESTION);

    await expect(page.getByLabel('Valor da despesa')).toHaveValue('1000000,01');
    await expect(page.locator(ALERT)).toHaveCount(0);
  });

  test('keeps the answers after a failed save and sends the same request key again', async ({
    page,
  }) => {
    await page.goto('/expenses/new');
    await proceed(page, CATEGORY_QUESTION);
    await proceed(page, DETAILS_QUESTION);
    await page.getByLabel('Valor da despesa').fill('50');

    expenses.failNext = { code: 'INTERNAL_ERROR', status: 500 };
    await page.getByRole('button', { name: RECORD }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'Não foi possível concluir o pedido. Tente novamente.',
    );
    await expect(page.getByLabel('Valor da despesa')).toHaveValue('50');

    await page.getByRole('button', { name: RECORD }).click();

    await expect(
      page.getByRole('heading', { name: 'A despesa foi registada.' }),
    ).toBeVisible();

    const [first, second] = changes(expenses, 'POST');

    expect(second.key).toBe(first.key);
    expect(expenses.expenses).toHaveLength(5);
  });

  test('says that an archived property accepts no new expense', async ({
    page,
  }) => {
    await page.goto('/expenses/new');
    await proceed(page, CATEGORY_QUESTION);
    await proceed(page, DETAILS_QUESTION);
    await page.getByLabel('Valor da despesa').fill('50');

    expenses.failNext = { code: 'ARCHIVED', status: 409 };
    await page.getByRole('button', { name: RECORD }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'Este imóvel está arquivado e não aceita novas despesas.',
    );
  });

  test('offers to save the invoice of the expense just recorded', async ({
    page,
  }) => {
    await page.goto('/expenses/new');
    await proceed(page, CATEGORY_QUESTION);
    await proceed(page, DETAILS_QUESTION);
    await page.getByLabel('Valor da despesa').fill('75,5');
    await page.getByRole('button', { name: RECORD }).click();
    await page
      .getByRole('link', { name: 'Guardar a fatura ou o recibo' })
      .click();
    await page.waitForURL(NEW_DOCUMENT_URL);
    await page.getByLabel('Ficheiro').setInputFiles({
      buffer: Buffer.from('%PDF-1.7 fatura'),
      mimeType: 'application/pdf',
      name: 'Fatura.pdf',
    });
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.getByLabel('A uma despesa')).toBeChecked();
    await expect(
      page.getByLabel('Qual despesa?').locator('option:checked'),
    ).toHaveText(/Manutenção e reparações · 75,50\s€ · 08\/12\/2026/);
  });

  test('corrects an expense', async ({ page }) => {
    await page.goto('/expenses');
    await page
      .getByRole('link', { name: /^Alterar Manutenção e reparações/ })
      .click();
    await page.waitForURL(EDIT_URL);

    await expect(
      page.getByRole('heading', { name: 'Apartamento da Baixa' }),
    ).toBeVisible();
    await expect(page.getByLabel('Valor da despesa')).toHaveValue('480,00');

    await page.getByLabel('Valor da despesa').fill('');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.locator('.field__error')).toHaveText(
      'Indique um valor em euros maior do que zero.',
    );

    await page.getByLabel('Valor da despesa').fill('495');
    await page.getByLabel('Tipo de despesa').selectOption('other');
    await page.getByLabel('Descrição (opcional)').fill('');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(status(page)).toHaveText('A despesa foi alterada.');

    expect(changes(expenses, 'PATCH').at(-1)).toMatchObject({
      body: {
        amount: 49_500,
        category: 'other',
        description: null,
        expenseDate: '2026-12-02',
      },
      path: `${LIST_PATH}/${REPAIR_ID}`,
    });
  });

  test('deletes an expense after a confirmation, unless it has documents', async ({
    page,
  }) => {
    await page.goto(`/expenses/edit?id=${INSURANCE_ID}`);
    await page.getByRole('button', { name: 'Apagar despesa' }).click();

    const dialog = page.getByRole('dialog');

    await expect(dialog).toContainText('Tem 30 dias para a recuperar');

    expenses.failNext = { code: 'DOCUMENTS_ATTACHED', status: 409 };
    await dialog.getByRole('button', { name: 'Apagar despesa' }).click();

    await expect(dialog.locator(ALERT)).toHaveText(
      'Não é possível apagar: esta despesa tem documentos guardados. Apague-os ou mude-os para outro registo primeiro.',
    );

    await dialog.getByRole('button', { name: 'Apagar despesa' }).click();

    await expect(status(page)).toHaveText('A despesa foi apagada.');

    await page.getByRole('link', { name: 'Voltar às despesas' }).click();
    await page.waitForURL(EXPENSES_URL);

    await expect(listed(page).locator('.records__item')).toHaveCount(2);
  });

  test('shows the documents of an expense on its page and in Documentos', async ({
    page,
  }) => {
    documents.documents.push({
      createdAt: '2026-12-03T10:00:00.000Z',
      id: 'document-5',
      mediaType: 'application/pdf',
      name: 'Fatura do canalizador.pdf',
      recordId: REPAIR_ID,
      recordType: 'expense',
      sizeBytes: 90_000,
      updatedAt: '2026-12-03T10:00:00.000Z',
      uploadedByUserId: 'user-1',
    });

    await page.goto(`/expenses/edit?id=${REPAIR_ID}`);

    const panel = page.locator('.panel', {
      has: page.getByRole('heading', { exact: true, name: 'Documentos' }),
    });

    await expect(panel.locator('.records__item')).toHaveText([
      /Fatura do canalizador\.pdf/,
    ]);
    await expect(
      panel.getByRole('link', { name: 'Guardar um documento aqui' }),
    ).toBeVisible();

    await page.goto('/documents');

    await expect(
      page.locator('.group', {
        has: page.getByRole('heading', {
          name: /Manutenção e reparações · 480,00\s€ · 02\/12\/2026 · despesa/,
        }),
      }),
    ).toContainText('Fatura do canalizador.pdf');
  });

  test('shows the expenses of a property on its page and records one there', async ({
    page,
  }) => {
    await page.goto(`/properties/view?id=${PROPERTY_ID}`);

    const panel = page.locator('.panel', {
      has: page.getByRole('heading', { exact: true, name: 'Despesas' }),
    });

    await expect(panel).toContainText(/Registou 3 despesas, no total de/);
    await expect(panel.locator('.records__item')).toHaveText([
      /Manutenção e reparações · 480,00\s€.*02\/12\/2026\. Canalizador/,
      /Condomínio/,
      /Impostos e taxas.*31\/05\/2025\. IMI/,
    ]);
    await expect(panel).not.toContainText('Apartamento da Baixa');

    await panel
      .getByRole('link', { name: 'Registar uma despesa aqui' })
      .click();
    await page.waitForURL(NEW_URL);

    await expect(page.getByLabel('Imóvel')).toHaveValue(PROPERTY_ID);
  });

  test('offers no new expense on an archived property', async ({ page }) => {
    await page.goto(`/properties/view?id=${ARCHIVED_PROPERTY_ID}`);

    const panel = page.locator('.panel', {
      has: page.getByRole('heading', { exact: true, name: 'Despesas' }),
    });

    await expect(panel.locator('.records__item')).toHaveText([/Seguros/]);
    await expect(panel.getByRole('link', { name: /^Alterar/ })).toHaveCount(1);
    await expect(
      panel.getByRole('link', { name: 'Registar uma despesa aqui' }),
    ).toHaveCount(0);
  });

  test('lets a viewer read, but not record or change', async ({ page }) => {
    backend.accounts = [
      { access: access('viewer'), id: 'own', name: null, role: 'member' },
    ];

    await page.goto('/expenses');

    await expect(listed(page).locator('.records__item')).toHaveCount(3);
    await expect(next(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: /^Alterar/ })).toHaveCount(0);

    await page.goto(`/expenses/edit?id=${REPAIR_ID}`);

    await expect(page.locator('.notice')).toHaveText(
      'Não tem permissão para fazer isto.',
    );

    await page.goto('/expenses/new');

    await expect(page.locator('.notice')).toHaveText(
      'Para registar uma despesa precisa de ser editor em Despesas e de ter acesso a Imóveis.',
    );
  });

  test('reserves the property names for a member without access to properties', async ({
    page,
  }) => {
    backend.accounts = [
      {
        access: access('editor', { properties: 'no_access' }),
        id: 'own',
        name: null,
        role: 'member',
      },
    ];

    await page.goto('/expenses');

    await expect(listed(page).locator('.records__item').first()).toContainText(
      'Nome reservado. 02/12/2026.',
    );
    await expect(page.getByLabel('Imóvel')).toHaveCount(0);
    await expect(next(page)).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: /^Alterar/ }).first(),
    ).toBeVisible();
  });

  test('reports an expense that does not exist', async ({ page }) => {
    await page.goto('/expenses/edit?id=missing');

    await expect(page.locator(ALERT)).toHaveText(
      'Esta despesa já não existe ou não tem acesso a ela.',
    );
  });

  test('fits a phone without scrolling sideways', async ({ page }) => {
    await page.setViewportSize(PHONE);

    for (const path of [
      '/expenses',
      '/expenses/new',
      `/expenses/edit?id=${REPAIR_ID}`,
    ]) {
      await page.goto(path);
      await expect(page.locator('.panel').first()).toBeVisible();

      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
      ).toBe(true);
    }
  });
});
