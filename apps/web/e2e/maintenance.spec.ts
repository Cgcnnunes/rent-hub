import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { access, createBackend, mockApi } from './backend';
import type { Backend } from './backend';
import { TODAY, createContracts, mockContracts } from './contracts-backend';
import { createDocuments, mockDocuments } from './documents-backend';
import type { Documents } from './documents-backend';
import { REPAIR_ID, createExpenses, mockExpenses } from './expenses-backend';
import {
  GATE_ID,
  HEATER_ID,
  PAINT_ID,
  TAP_ID,
  createMaintenance,
  mockMaintenance,
} from './maintenance-backend';
import type { MaintenanceRecords } from './maintenance-backend';
import {
  ARCHIVED_PROPERTY_ID,
  PROPERTY_ID,
  createPortfolio,
  mockPortfolio,
} from './portfolio-backend';

const ALERT = '.notice[role=alert]';
const LIST_URL = /\/maintenance\/?$/;
const NEW_URL = /\/maintenance\/new\/?/;
const VIEW_URL = /\/maintenance\/view\/?\?id=/;
const EDIT_URL = /\/maintenance\/edit\/?\?id=/;
const NEW_DOCUMENT_URL = /\/documents\/new\/?\?recordType=maintenance/;
const PHONE = { height: 800, width: 390 };
const PROPERTY_QUESTION = 'Em que imóvel é o trabalho?';
const WHAT_QUESTION = 'O que é preciso fazer?';
const WHEN_QUESTION = 'Quando foi comunicado?';
const COMPLETE_QUESTION = 'Em que dia ficou concluído?';
const RECORD = 'Registar um trabalho';
const LIST_PATH = '/accounts/own/maintenance';
const EARLY_DATE =
  'Esta data não pode ser anterior à data em que foi comunicado.';
const INVALID_FIELDS = 'Verifique os campos assinalados e tente novamente.';

function next(page: Page): Locator {
  return page.locator('.next');
}

function status(page: Page): Locator {
  // The page's own status comes first; the documents panel has another.
  return page.locator('.form__status').first();
}

function panel(page: Page, title: string): Locator {
  return page.locator('.panel', {
    has: page.getByRole('heading', { exact: true, name: title }),
  });
}

function changes(maintenance: MaintenanceRecords, method: string) {
  return maintenance.requests.filter((request) => request.method === method);
}

async function proceed(page: Page, question: string): Promise<void> {
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: question })).toBeFocused();
}

async function press(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { exact: true, name }).click();
}

test.describe('maintenance', () => {
  let backend: Backend;
  let documents: Documents;
  let maintenance: MaintenanceRecords;

  test.beforeEach(async ({ page }) => {
    const portfolio = createPortfolio();
    const expenses = createExpenses();

    backend = createBackend();
    documents = createDocuments();
    maintenance = createMaintenance();

    await page.clock.setFixedTime(TODAY);
    await mockApi(page, backend);
    await mockPortfolio(page, portfolio);
    await mockContracts(page, createContracts(), portfolio);
    await mockDocuments(page, documents);
    await mockExpenses(page, expenses);
    await mockMaintenance(page, maintenance, expenses);
  });

  test('reaches the list from the navigation and shows what is pending first', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('link', { name: 'Manutenção' })
      .click();
    await page.waitForURL(LIST_URL);

    await expect(next(page)).toContainText('Há alguma coisa para arranjar?');

    const pending = panel(page, 'Por tratar');

    await expect(pending).toContainText('Há 2 trabalhos por tratar.');
    await expect(pending.locator('.records__item')).toHaveText([
      /Torneira da cozinha a pingar.*Apartamento da Baixa\. Por fazer\. Comunicado a 02\/12\/2026\./,
      /Pintar a sala.*Apartamento da Baixa\. Em curso\. Comunicado a 20\/11\/2026\. Previsto para 15\/12\/2026\./,
    ]);

    await expect(
      panel(page, 'Já fechados').locator('.records__item'),
    ).toHaveText([
      /Esquentador novo.*Apartamento da Baixa\. Concluído a 10\/10\/2026\. Custou 480,00\s€\./,
      /Trocar o portão.*Garagem antiga\. Cancelado\./,
    ]);

    expect(maintenance.requests.at(-1)).toMatchObject({
      path: LIST_PATH,
      query: '',
    });
  });

  test('narrows the list by property and status', async ({ page }) => {
    await page.goto('/maintenance');
    await page.getByLabel('Imóvel').selectOption({ label: 'Garagem antiga' });

    await expect(page.locator('.records__item')).toHaveText([
      /Trocar o portão/,
    ]);
    await expect(panel(page, 'Por tratar')).toHaveCount(0);

    await page
      .getByLabel('Estado', { exact: true })
      .selectOption({ label: 'Por fazer' });

    await expect(page.locator('.notice')).toHaveText(
      'Não há trabalhos com estas escolhas.',
    );

    expect(maintenance.requests.at(-1)).toMatchObject({
      path: LIST_PATH,
      query: `?status=open&propertyId=${ARCHIVED_PROPERTY_ID}`,
    });

    await page.getByLabel('Imóvel').selectOption({ label: 'Todos os imóveis' });

    await expect(page.locator('.records__item')).toHaveText([
      /Torneira da cozinha a pingar/,
    ]);
  });

  test('records a piece of work in three steps', async ({ page }) => {
    await page.goto('/maintenance');
    await next(page).getByRole('link', { name: RECORD }).click();
    await page.waitForURL(NEW_URL);

    await expect(page.locator('.steps')).toHaveText('Passo 1 de 3');
    await expect(
      page.getByRole('heading', { name: PROPERTY_QUESTION }),
    ).toBeFocused();
    // An archived property accepts no new record, so it is not offered.
    await expect(page.getByLabel('Imóvel').locator('option')).toHaveText([
      'Apartamento da Baixa',
    ]);

    await proceed(page, WHAT_QUESTION);
    await press(page, 'Continuar');

    await expect(page.locator(ALERT)).toHaveText(INVALID_FIELDS);
    await expect(page.getByLabel('Trabalho', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );

    await page
      .getByLabel('Trabalho', { exact: true })
      .fill('  Fechadura da porta ');
    await page.getByLabel('Descrição (opcional)').fill('Não tranca bem');
    await proceed(page, WHEN_QUESTION);

    await expect(page.getByLabel('Data em que foi comunicado')).toHaveValue(
      '2026-12-08',
    );

    await page.getByLabel('Data prevista (opcional)').fill('2026-12-01');
    await press(page, RECORD);

    await expect(page.locator('.field__error')).toHaveText(EARLY_DATE);
    expect(changes(maintenance, 'POST')).toHaveLength(0);

    await page.getByLabel('Data prevista (opcional)').fill('2026-12-20');
    await page.getByLabel('Estimativa do custo (opcional)').fill('150');
    await press(page, RECORD);

    await expect(
      page.getByRole('heading', { name: 'O trabalho foi registado.' }),
    ).toBeVisible();
    await expect(page.locator('.panel').first()).toContainText(
      'Fechadura da porta. Apartamento da Baixa. Por fazer. Comunicado a 08/12/2026. Previsto para 20/12/2026.',
    );

    expect(changes(maintenance, 'POST')).toMatchObject([
      {
        body: {
          description: 'Não tranca bem',
          estimatedAmount: 15_000,
          plannedDate: '2026-12-20',
          reportedDate: '2026-12-08',
          title: 'Fechadura da porta',
        },
        path: `/accounts/own/properties/${PROPERTY_ID}/maintenance`,
      },
    ]);

    await page.getByRole('link', { name: 'Abrir o trabalho' }).click();
    await page.waitForURL(VIEW_URL);

    await expect(
      page.getByRole('heading', { name: 'Fechadura da porta' }),
    ).toBeVisible();
    await expect(panel(page, 'Custos')).toContainText(
      /Estimativa: 150,00\s€\./,
    );
  });

  test('keeps the answers when going back and after a failed save', async ({
    page,
  }) => {
    await page.goto('/maintenance/new');
    await proceed(page, WHAT_QUESTION);
    await page.getByLabel('Trabalho', { exact: true }).fill('Limpar o algeroz');
    await proceed(page, WHEN_QUESTION);
    await page.getByLabel('Estimativa do custo (opcional)').fill('abc');
    await press(page, RECORD);

    await expect(page.locator('.field__error')).toHaveText(
      'Indique um valor em euros maior do que zero.',
    );

    await press(page, 'Voltar atrás');

    await expect(page.getByLabel('Trabalho', { exact: true })).toHaveValue(
      'Limpar o algeroz',
    );
    await expect(page.locator(ALERT)).toHaveCount(0);

    await proceed(page, WHEN_QUESTION);
    await page.getByLabel('Estimativa do custo (opcional)').fill('');

    maintenance.failNext = { code: 'ARCHIVED', status: 409 };
    await press(page, RECORD);

    await expect(page.locator(ALERT)).toHaveText(
      'Este imóvel está arquivado e não aceita novos trabalhos.',
    );

    await press(page, RECORD);

    await expect(
      page.getByRole('heading', { name: 'O trabalho foi registado.' }),
    ).toBeVisible();
    expect(maintenance.records).toHaveLength(5);
  });

  test('starts, completes with its date, and reopens a piece of work', async ({
    page,
  }) => {
    await page.goto('/maintenance');
    await page
      .getByRole('link', { name: 'Abrir Torneira da cozinha a pingar' })
      .click();
    await page.waitForURL(VIEW_URL);

    const record = panel(page, 'Torneira da cozinha a pingar');

    await expect(record).toContainText(
      'Apartamento da Baixa. Por fazer. Comunicado a 02/12/2026.',
    );
    await expect(record).toContainText('O inquilino avisou por telefone.');

    await press(page, 'Começar o trabalho');

    await expect(status(page)).toHaveText('O trabalho está em curso.');
    await expect(record).toContainText('Em curso.');

    await press(page, 'Marcar como concluído');

    await expect(
      page.getByRole('heading', { name: COMPLETE_QUESTION }),
    ).toBeFocused();
    await expect(page.getByLabel('Data de conclusão')).toHaveValue(
      '2026-12-08',
    );

    await page.getByLabel('Data de conclusão').fill('2026-12-01');
    await press(page, 'Concluir');

    await expect(page.locator('.field__error')).toHaveText(EARLY_DATE);

    await page.getByLabel('Data de conclusão').fill('2026-12-05');
    await press(page, 'Concluir');

    await expect(status(page)).toHaveText('O trabalho ficou concluído.');
    await expect(record).toContainText('Concluído a 05/12/2026.');
    await expect(next(page).getByRole('button')).toHaveText([
      'Reabrir o trabalho',
    ]);

    await press(page, 'Reabrir o trabalho');

    await expect(status(page)).toHaveText('O trabalho foi reaberto.');
    await expect(record).toContainText('Por fazer.');

    expect(changes(maintenance, 'PATCH').map(({ body }) => body)).toEqual([
      { status: 'in_progress' },
      { completedDate: '2026-12-05', status: 'completed' },
      { status: 'open' },
    ]);
  });

  test('puts work back to do, cancels it, and reports a refused change', async ({
    page,
  }) => {
    await page.goto(`/maintenance/view?id=${PAINT_ID}`);

    await expect(next(page).getByRole('button')).toHaveText([
      'Marcar como concluído',
      'Voltar a por fazer',
      'Cancelar o trabalho',
    ]);

    maintenance.failNext = { code: 'MAINTENANCE_CHANGED', status: 409 };
    await press(page, 'Voltar a por fazer');

    await expect(page.locator(ALERT)).toHaveText(
      'Este trabalho foi alterado entretanto. Tente novamente para ver como ficou.',
    );

    await press(page, 'Voltar a por fazer');

    await expect(status(page)).toHaveText(
      'O trabalho voltou a ficar por fazer.',
    );
    await expect(page.locator(ALERT)).toHaveCount(0);

    await press(page, 'Cancelar o trabalho');

    await expect(status(page)).toHaveText('O trabalho foi cancelado.');
    await expect(panel(page, 'Pintar a sala')).toContainText(
      'Apartamento da Baixa. Cancelado.',
    );
    await expect(next(page).getByRole('button')).toHaveText([
      'Reabrir o trabalho',
    ]);
  });

  test('keeps the estimate apart and adds up the linked expenses', async ({
    page,
  }) => {
    await page.goto(`/maintenance/view?id=${PAINT_ID}`);

    const costs = panel(page, 'Custos');

    await expect(costs).toContainText(/Estimativa: 200,00\s€\./);
    await expect(costs).toContainText(
      'Ainda não há despesas juntas a este trabalho.',
    );
    await expect(
      costs.getByLabel('Despesa já registada').locator('option'),
    ).toHaveText([
      /Manutenção e reparações · 480,00\s€ · 02\/12\/2026/,
      /Condomínio · 62,60\s€ · 15\/11\/2026/,
      /Impostos e taxas · 890,00\s€ · 31\/05\/2025/,
    ]);

    await press(page, 'Juntar esta despesa');

    await expect(status(page)).toHaveText(
      'A despesa foi junta a este trabalho.',
    );
    await expect(costs).toContainText(
      /Custou até agora 480,00\s€, em 1 despesa\./,
    );

    await costs.getByLabel('Despesa já registada').selectOption('expense-4');
    await press(page, 'Juntar esta despesa');

    await expect(costs).toContainText(
      /Custou até agora 1\s?370,00\s€, em 2 despesas\./,
    );
    await expect(costs.locator('.records__item')).toHaveText([
      /Manutenção e reparações · 480,00\s€.*02\/12\/2026\. Canalizador, fuga na cozinha/,
      /Impostos e taxas · 890,00\s€.*31\/05\/2025\. IMI/,
    ]);
    await expect(costs).toContainText(/Estimativa: 200,00\s€\./);

    await costs.getByRole('button', { name: /^Desligar Impostos/ }).click();

    await expect(status(page)).toHaveText(
      'A despesa foi desligada deste trabalho.',
    );
    await expect(costs.locator('.records__item')).toHaveCount(1);

    expect(
      maintenance.requests
        .filter(({ method }) => method === 'PUT' || method === 'DELETE')
        .map(({ method, path }) => `${method} ${path}`),
    ).toEqual([
      `PUT ${LIST_PATH}/${PAINT_ID}/expenses/${REPAIR_ID}`,
      `PUT ${LIST_PATH}/${PAINT_ID}/expenses/expense-4`,
      `DELETE ${LIST_PATH}/${PAINT_ID}/expenses/expense-4`,
    ]);
  });

  test('says when an expense already belongs to another piece of work', async ({
    page,
  }) => {
    await page.goto(`/maintenance/view?id=${TAP_ID}`);

    maintenance.failNext = { code: 'EXPENSE_ALREADY_LINKED', status: 409 };
    await press(page, 'Juntar esta despesa');

    await expect(page.locator(ALERT)).toHaveText(
      'Esta despesa já está junta a outro trabalho.',
    );
    await expect(
      page.getByRole('link', { name: 'Registar uma despesa nova' }),
    ).toHaveAttribute('href', new RegExp(`property=${PROPERTY_ID}`));
  });

  test('hides the costs from a member without access to expenses', async ({
    page,
  }) => {
    backend.accounts = [
      {
        access: access('editor', { expenses: 'no_access' }),
        id: 'own',
        name: null,
        role: 'member',
      },
    ];
    maintenance.hideCosts = true;

    await page.goto(`/maintenance/view?id=${HEATER_ID}`);

    const costs = panel(page, 'Custos');

    await expect(costs).toContainText('Sem estimativa.');
    await expect(costs.locator('.notice')).toHaveText(
      'Não tem acesso às despesas, por isso os custos reais não são mostrados.',
    );
    await expect(costs.getByRole('button')).toHaveCount(0);
    await expect(panel(page, 'Esquentador novo')).toContainText(
      'Concluído a 10/10/2026.',
    );
    await expect(
      page.getByRole('button', { name: 'Reabrir o trabalho' }),
    ).toBeVisible();
  });

  test('corrects a piece of work and its completion date', async ({ page }) => {
    await page.goto(`/maintenance/view?id=${HEATER_ID}`);
    await page.getByRole('link', { name: 'Alterar os dados' }).click();
    await page.waitForURL(EDIT_URL);

    await expect(
      page.getByRole('heading', { name: 'Apartamento da Baixa' }),
    ).toBeVisible();
    await expect(page.getByLabel('Trabalho', { exact: true })).toHaveValue(
      'Esquentador novo',
    );

    await page.getByLabel('Trabalho', { exact: true }).fill('');
    await page.getByLabel('Data de conclusão').fill('2026-10-01');
    await press(page, 'Guardar');

    await expect(page.locator(ALERT)).toHaveText(INVALID_FIELDS);
    await expect(page.locator('.field__error')).toHaveText([
      'Diga em poucas palavras qual é o trabalho.',
      EARLY_DATE,
    ]);
    expect(changes(maintenance, 'PATCH')).toHaveLength(0);

    await page
      .getByLabel('Trabalho', { exact: true })
      .fill('Esquentador substituído');
    await page.getByLabel('Data de conclusão').fill('2026-10-12');
    await page.getByLabel('Estimativa do custo (opcional)').fill('450,5');
    await press(page, 'Guardar');

    await expect(status(page)).toHaveText('As alterações foram guardadas.');

    expect(changes(maintenance, 'PATCH')).toMatchObject([
      {
        body: {
          completedDate: '2026-10-12',
          description: null,
          estimatedAmount: 45_050,
          plannedDate: null,
          reportedDate: '2026-10-03',
          title: 'Esquentador substituído',
        },
        path: `${LIST_PATH}/${HEATER_ID}`,
      },
    ]);

    await page.getByRole('link', { name: 'Voltar ao trabalho' }).click();
    await page.waitForURL(VIEW_URL);

    await expect(panel(page, 'Esquentador substituído')).toContainText(
      'Concluído a 12/10/2026.',
    );
  });

  test('asks for no completion date while the work is not completed', async ({
    page,
  }) => {
    await page.goto(`/maintenance/edit?id=${TAP_ID}`);

    await expect(page.getByLabel('Data em que foi comunicado')).toHaveValue(
      '2026-12-02',
    );
    await expect(page.getByLabel('Data de conclusão')).toHaveCount(0);

    maintenance.failNext = {
      code: 'VALIDATION_FAILED',
      fields: ['plannedDate'],
      status: 422,
    };
    await press(page, 'Guardar');

    await expect(page.locator(ALERT)).toHaveText(EARLY_DATE);
  });

  test('deletes a piece of work after a confirmation, unless it has documents', async ({
    page,
  }) => {
    await page.goto(`/maintenance/edit?id=${GATE_ID}`);
    await press(page, 'Apagar trabalho');

    const dialog = page.getByRole('dialog');

    await expect(dialog).toContainText('Tem 30 dias para o recuperar');

    maintenance.failNext = { code: 'DOCUMENTS_ATTACHED', status: 409 };
    await dialog.getByRole('button', { name: 'Apagar trabalho' }).click();

    await expect(dialog.locator(ALERT)).toHaveText(
      'Não é possível apagar: este trabalho tem documentos guardados. Apague-os ou mude-os para outro registo primeiro.',
    );

    await dialog.getByRole('button', { name: 'Apagar trabalho' }).click();

    await expect(status(page)).toHaveText('O trabalho foi apagado.');

    await page.getByRole('link', { name: 'Voltar à manutenção' }).click();
    await page.waitForURL(LIST_URL);

    await expect(page.locator('.records__item')).toHaveCount(3);
  });

  test('shows the documents of a piece of work and saves one for it', async ({
    page,
  }) => {
    documents.documents.push({
      createdAt: '2026-12-03T10:00:00.000Z',
      id: 'document-5',
      mediaType: 'image/jpeg',
      name: 'Fotografia da torneira.jpg',
      recordId: TAP_ID,
      recordType: 'maintenance',
      sizeBytes: 90_000,
      updatedAt: '2026-12-03T10:00:00.000Z',
      uploadedByUserId: 'user-1',
    });

    await page.goto('/documents');

    await expect(
      page.locator('.group', {
        has: page.getByRole('heading', {
          name: /Torneira da cozinha a pingar · 02\/12\/2026 · manutenção/,
        }),
      }),
    ).toContainText('Fotografia da torneira.jpg');

    await page.goto(`/maintenance/view?id=${TAP_ID}`);

    const shown = panel(page, 'Documentos');

    await expect(shown.locator('.records__item')).toHaveText([
      /Fotografia da torneira\.jpg/,
    ]);

    await shown
      .getByRole('link', { name: 'Guardar um documento aqui' })
      .click();
    await page.waitForURL(NEW_DOCUMENT_URL);
    await page.getByLabel('Ficheiro').setInputFiles({
      buffer: Buffer.from('%PDF-1.7 orçamento'),
      mimeType: 'application/pdf',
      name: 'Orçamento.pdf',
    });
    await press(page, 'Continuar');

    await expect(page.getByLabel('A uma manutenção')).toBeChecked();
    await expect(
      page.getByLabel('Qual manutenção?').locator('option:checked'),
    ).toHaveText(/Torneira da cozinha a pingar · 02\/12\/2026/);
  });

  test('shows the work of a property on its page and records one there', async ({
    page,
  }) => {
    await page.goto(`/properties/view?id=${PROPERTY_ID}`);

    const shown = panel(page, 'Manutenção');

    await expect(shown.locator('.records__item')).toHaveText([
      /Torneira da cozinha a pingar.*Por fazer\. Comunicado a 02\/12\/2026\./,
      /Pintar a sala/,
      /Esquentador novo.*Concluído a 10\/10\/2026\./,
    ]);
    await expect(shown).not.toContainText('Apartamento da Baixa');

    await shown
      .getByRole('link', { name: 'Registar um trabalho aqui' })
      .click();
    await page.waitForURL(NEW_URL);

    await expect(page.getByLabel('Imóvel')).toHaveValue(PROPERTY_ID);
  });

  test('offers no new work on an archived property', async ({ page }) => {
    await page.goto(`/properties/view?id=${ARCHIVED_PROPERTY_ID}`);

    const shown = panel(page, 'Manutenção');

    await expect(shown.locator('.records__item')).toHaveText([
      /Trocar o portão.*Cancelado\./,
    ]);
    await expect(
      shown.getByRole('link', { name: 'Registar um trabalho aqui' }),
    ).toHaveCount(0);
  });

  test('lets a viewer read, but not record or change', async ({ page }) => {
    backend.accounts = [
      { access: access('viewer'), id: 'own', name: null, role: 'member' },
    ];

    await page.goto('/maintenance');

    await expect(page.locator('.records__item')).toHaveCount(4);
    await expect(next(page)).toHaveCount(0);

    await page.getByRole('link', { name: 'Abrir Esquentador novo' }).click();
    await page.waitForURL(VIEW_URL);

    await expect(panel(page, 'Custos')).toContainText(
      /Custou até agora 480,00\s€, em 1 despesa\./,
    );
    await expect(next(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Desligar/ })).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Alterar os dados' }),
    ).toHaveCount(0);
    await expect(page.getByLabel('Despesa já registada')).toHaveCount(0);

    await page.goto(`/maintenance/edit?id=${HEATER_ID}`);

    await expect(page.locator('.notice')).toHaveText(
      'Não tem permissão para fazer isto.',
    );

    await page.goto('/maintenance/new');

    await expect(page.locator('.notice')).toHaveText(
      'Para registar um trabalho precisa de ser editor em Manutenção e de ter acesso a Imóveis.',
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

    await page.goto('/maintenance');

    await expect(page.locator('.records__item').first()).toContainText(
      'Nome reservado. Por fazer.',
    );
    await expect(page.getByLabel('Imóvel')).toHaveCount(0);
    await expect(next(page)).toHaveCount(0);
  });

  test('reports a piece of work that does not exist', async ({ page }) => {
    await page.goto('/maintenance/view?id=missing');

    await expect(page.locator(ALERT)).toHaveText(
      'Este trabalho já não existe ou não tem acesso a ele.',
    );

    await page.goto('/maintenance/view');

    await expect(page.locator('.notice')).toHaveText(
      'Não foi indicado nenhum registo.',
    );
  });

  test('fits a phone without scrolling sideways', async ({ page }) => {
    await page.setViewportSize(PHONE);

    for (const path of [
      '/maintenance',
      '/maintenance/new',
      `/maintenance/view?id=${HEATER_ID}`,
      `/maintenance/edit?id=${HEATER_ID}`,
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
