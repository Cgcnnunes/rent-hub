import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { access, createBackend, memberAccount, mockApi } from './backend';
import type { Backend } from './backend';
import { SIGNED_CONTRACT_ID, TODAY, createContracts, mockContracts } from './contracts-backend';
import {
  CONTRACT_DOCUMENT_ID,
  PHOTO_ID,
  createDocuments,
  fillDocuments,
  mockDocuments,
} from './documents-backend';
import type { Documents } from './documents-backend';
import { OTHER_TENANT_ID, PROPERTY_ID, createPortfolio, mockPortfolio } from './portfolio-backend';
import { ALERT } from './fixtures';
import { fitsAPhone, next, proceed } from './page-helpers';

const DOCUMENTS_URL = /\/documents\/?$/;
const NEW_URL = /\/documents\/new\/?/;
const EDIT_URL = /\/documents\/edit\/?\?id=/;
const PDF = {
  buffer: Buffer.from('%PDF-1.7 recibo'),
  mimeType: 'application/pdf',
};
const FILE_QUESTION = 'Que ficheiro quer guardar?';
const BELONGS_QUESTION = 'A que pertence este documento?';
const NAME_QUESTION = 'Com que nome fica guardado?';
const SAVE = 'Guardar um documento';
const UNAVAILABLE = 'Ainda não é possível guardar documentos';

function status(page: Page): Locator {
  return page.locator('.form__status');
}

function group(page: Page, title: string): Locator {
  return page.locator('.group', {
    has: page.getByRole('heading', { name: title }),
  });
}

function uploads(documents: Documents) {
  return documents.requests.filter((request) => request.method === 'POST');
}

async function chooseFile(page: Page, name: string): Promise<void> {
  await page.getByLabel('Ficheiro').setInputFiles({ ...PDF, name });
}

async function saveReceipt(page: Page): Promise<void> {
  await page.goto('/documents/new');
  await chooseFile(page, 'Recibo.pdf');
  await proceed(page, BELONGS_QUESTION);
  await proceed(page, NAME_QUESTION);
  await page.getByRole('button', { name: SAVE }).click();
}

test.describe('documents', () => {
  let backend: Backend;
  let documents: Documents;

  test.beforeEach(async ({ page }) => {
    const portfolio = createPortfolio();

    backend = createBackend();
    documents = createDocuments();

    await page.clock.setFixedTime(TODAY);
    await mockApi(page, backend);
    await mockPortfolio(page, portfolio);
    await mockContracts(page, createContracts(), portfolio);
    await mockDocuments(page, documents);
  });

  test('reaches the list from the navigation and groups documents by record', async ({ page }) => {
    await page.goto('/dashboard');
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('link', { name: 'Documentos' })
      .click();
    await page.waitForURL(DOCUMENTS_URL);

    await expect(next(page)).toContainText('Tem um papel para guardar?');

    await expect(group(page, 'Apartamento da Baixa · imóvel').locator('.records__item')).toHaveText(
      [/Vistoria entrada.*Fotografia, 3,4 MB\. Guardado a 02\/01\/2026\./],
    );

    await expect(group(page, 'Maria Santos · inquilino')).toContainText(
      /Comprovativo IBAN\.pdf.*PDF, 220\skB\./,
    );

    await expect(group(page, 'Apartamento da Baixa · Quarto azul · Maria Santos')).toContainText(
      'Contrato assinado.pdf',
    );

    // The archived property is not among the records that can be chosen.
    await expect(group(page, 'Registo arquivado ou indisponível · imóvel')).toContainText(
      'Caderneta predial.pdf',
    );

    await expect(page.locator('.panel')).toContainText(
      'Espaço usado pelos seus documentos: 5,5 MB.',
    );
  });

  test('shows a long list piece by piece', async ({ page }) => {
    fillDocuments(documents, 30);

    await page.goto('/documents');

    const rows = page.locator('.records__item');
    const more = page.getByRole('button', { name: 'Mostrar mais documentos' });

    await expect(rows).toHaveCount(25);
    await expect(page.getByText('A mostrar 25 de 30 documentos.')).toBeVisible();

    await page.route(/cursor=/, (route) => route.abort(), { times: 1 });
    await more.click();

    await expect(page.locator(ALERT)).toBeVisible();
    await expect(rows).toHaveCount(25);

    await more.click();

    await expect(rows).toHaveCount(30);
    await expect(page.getByText('A mostrar 30 de 30 documentos.')).toBeVisible();
    await expect(more).toHaveCount(0);
    await expect(page.locator(ALERT)).toHaveCount(0);
  });

  test('leaves the total out for a member who cannot see every document', async ({ page }) => {
    fillDocuments(documents, 30);
    backend.accounts = [memberAccount({ ...access('viewer'), expenses: 'no_access' })];

    await page.goto('/documents');

    await expect(page.getByText('A mostrar 25 documentos.')).toBeVisible();
  });

  test('says what it is waiting for while a file is checked', async ({ page }) => {
    const held = Promise.withResolvers<void>();

    documents.uploadHeld = held.promise;

    await saveReceipt(page);

    await expect(page.getByRole('heading', { name: 'A guardar o documento…' })).toBeVisible();
    await expect(page.locator('.panel')).toContainText(
      'Estamos a verificar se o ficheiro é seguro. Pode demorar até meio minuto. Não feche esta página.',
    );

    held.resolve();

    await expect(page.getByRole('heading', { name: 'O documento foi guardado.' })).toBeVisible();
  });

  test('saves a document in three steps and sends nothing before the last', async ({ page }) => {
    await page.goto('/documents');
    await next(page).getByRole('link', { name: SAVE }).click();
    await page.waitForURL(NEW_URL);

    await expect(page.locator('.steps')).toHaveText('Passo 1 de 3');
    await chooseFile(page, 'Recibo março.pdf');
    await expect(page.locator('.panel')).toContainText('Ficheiro escolhido: Recibo março.pdf');

    await proceed(page, BELONGS_QUESTION);
    await expect(page.getByLabel('A um imóvel')).toBeChecked();
    await page.getByLabel('A um inquilino').check();
    await page.getByLabel('Qual inquilino?').selectOption(OTHER_TENANT_ID);

    await proceed(page, NAME_QUESTION);
    await expect(page.getByLabel('Nome do documento')).toHaveValue('Recibo março.pdf');
    await expect(page.locator('.panel')).toContainText('Pertence a: Bruno Costa');
    await page.getByLabel('Nome do documento').fill('Recibo de março');

    expect(uploads(documents)).toHaveLength(0);

    await page.getByRole('button', { name: SAVE }).click();

    await expect(page.getByRole('heading', { name: 'O documento foi guardado.' })).toBeVisible();

    expect(uploads(documents)).toEqual([
      {
        body: null,
        contentType: 'application/pdf',
        method: 'POST',
        name: encodeURIComponent('Recibo de março'),
        path: '/accounts/own/documents',
        query: `?recordType=tenant&recordId=${OTHER_TENANT_ID}`,
        size: PDF.buffer.byteLength,
      },
    ]);

    await page.getByRole('link', { name: 'Voltar aos documentos' }).first().click();
    await page.waitForURL(DOCUMENTS_URL);

    await expect(group(page, 'Bruno Costa · inquilino')).toContainText('Recibo de março');
  });

  test('keeps the answers when going back a step', async ({ page }) => {
    await page.goto('/documents/new');
    await chooseFile(page, 'Recibo.pdf');
    await proceed(page, BELONGS_QUESTION);
    await page.getByLabel('A um contrato').check();
    await page.getByRole('button', { name: 'Voltar atrás' }).click();

    await expect(page.getByRole('heading', { name: FILE_QUESTION })).toBeFocused();
    await expect(page.locator('.panel')).toContainText('Ficheiro escolhido: Recibo.pdf');

    await proceed(page, BELONGS_QUESTION);
    await expect(page.getByLabel('A um contrato')).toBeChecked();
  });

  test('refuses a missing file, a wrong type, and a bad name before sending', async ({ page }) => {
    await page.goto('/documents/new');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.locator(ALERT)).toHaveText('Escolha um ficheiro para continuar.');

    await page.getByLabel('Ficheiro').setInputFiles({
      buffer: Buffer.from('notas'),
      mimeType: 'text/plain',
      name: 'notas.txt',
    });
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.locator(ALERT)).toContainText(
      'Só pode guardar um PDF ou uma fotografia JPEG ou PNG.',
    );

    await chooseFile(page, 'Recibo.pdf');
    await proceed(page, BELONGS_QUESTION);
    await proceed(page, NAME_QUESTION);
    await page.getByLabel('Nome do documento').fill('pasta/recibo');
    await page.getByRole('button', { name: SAVE }).click();

    await expect(page.locator(ALERT)).toHaveText('Escreva um nome sem as barras / e \\.');
    expect(uploads(documents)).toHaveLength(0);
  });

  test('explains why a file was not saved and lets the person try again', async ({ page }) => {
    documents.failNext = { code: 'FILE_REJECTED', status: 422 };

    await saveReceipt(page);

    await expect(page.locator(ALERT)).toHaveText(
      'O ficheiro não passou na verificação de segurança e não foi guardado.',
    );

    documents.failNext = { code: 'SCAN_UNAVAILABLE', status: 503 };
    await page.getByRole('button', { name: SAVE }).click();

    await expect(page.locator(ALERT)).toContainText('Não foi possível verificar o ficheiro agora.');

    documents.failNext = { code: 'STORAGE_FULL', status: 507 };
    await page.getByRole('button', { name: SAVE }).click();

    await expect(page.locator(ALERT)).toContainText('Não há espaço para guardar mais documentos.');

    await page.getByRole('button', { name: SAVE }).click();

    await expect(page.getByRole('heading', { name: 'O documento foi guardado.' })).toBeVisible();
  });

  test('says so when documents cannot be saved yet', async ({ page }) => {
    documents.uploadsAvailable = false;

    await page.goto('/documents');

    await expect(next(page)).toContainText(UNAVAILABLE);
    await expect(next(page)).toContainText('Os documentos já guardados continuam disponíveis.');
    await expect(page.getByRole('link', { name: SAVE })).toHaveCount(0);
    await expect(page.locator('.records__item')).toHaveCount(4);

    await page.goto('/documents/new');

    await expect(next(page)).toContainText(UNAVAILABLE);
    await expect(page.getByLabel('Ficheiro')).toHaveCount(0);

    await page.goto(`/properties/view?id=${PROPERTY_ID}`);

    await expect(page.getByText(`${UNAVAILABLE}.`)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Guardar um documento aqui' })).toHaveCount(0);
  });

  test('renames a document and moves it to another record', async ({ page }) => {
    await page.goto('/documents');
    await page.getByRole('link', { name: 'Alterar Vistoria entrada' }).click();
    await page.waitForURL(EDIT_URL);

    await expect(page.getByLabel('A um imóvel')).toBeChecked();
    await page.getByLabel('Nome do documento').fill('Vistoria de entrada');
    await page.getByLabel('A um contrato').check();
    await page.getByRole('button', { exact: true, name: 'Guardar' }).click();

    await expect(status(page)).toHaveText('O documento foi alterado.');

    expect(documents.requests.find((request) => request.method === 'PATCH')).toMatchObject({
      body: {
        name: 'Vistoria de entrada',
        recordId: SIGNED_CONTRACT_ID,
        recordType: 'contract',
      },
      path: `/accounts/own/documents/${PHOTO_ID}`,
    });
  });

  test('deletes a document after a confirmation', async ({ page }) => {
    await page.goto(`/documents/edit?id=${CONTRACT_DOCUMENT_ID}`);
    await page.getByRole('button', { name: 'Apagar documento' }).click();

    const dialog = page.getByRole('dialog');

    await expect(dialog).toContainText('Tem 30 dias para o recuperar');

    documents.failNext = { code: 'NOT_FOUND', status: 404 };
    await dialog.getByRole('button', { name: 'Apagar documento' }).click();

    await expect(dialog.locator(ALERT)).toHaveText(
      'Este documento já não existe ou não tem acesso a ele.',
    );

    await dialog.getByRole('button', { name: 'Apagar documento' }).click();

    await expect(status(page)).toHaveText('O documento foi apagado.');

    await page.getByRole('link', { name: 'Voltar aos documentos' }).click();
    await page.waitForURL(DOCUMENTS_URL);

    await expect(page.locator('.records__item')).toHaveCount(3);
    await expect(page.getByText('Contrato assinado.pdf')).toHaveCount(0);
  });

  test('downloads a file under its name with the right extension', async ({ page }) => {
    await page.goto('/documents');

    const download = page.waitForEvent('download');

    await page.getByRole('button', { name: 'Descarregar Vistoria entrada' }).click();

    expect((await download).suggestedFilename()).toBe('Vistoria entrada.jpg');

    await expect(status(page)).toHaveText('O documento foi descarregado para o seu dispositivo.');
  });

  test('lets a viewer read and download, but not save or change', async ({ page }) => {
    backend.accounts = [memberAccount(access('viewer'))];

    await page.goto('/documents');

    await expect(page.locator('.records__item')).toHaveCount(4);
    await expect(next(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: /^Alterar/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Descarregar/ })).toHaveCount(4);

    await page.goto(`/documents/edit?id=${PHOTO_ID}`);

    await expect(page.locator('.notice')).toHaveText('Não tem permissão para fazer isto.');
  });

  test('shows the documents of a property on its page and saves a new one there', async ({
    page,
  }) => {
    await page.goto(`/properties/view?id=${PROPERTY_ID}`);

    const panel = page.locator('.panel', {
      has: page.getByRole('heading', { exact: true, name: 'Documentos' }),
    });

    await expect(panel.locator('.records__item')).toHaveText([/Vistoria entrada/]);

    await panel.getByRole('link', { name: 'Guardar um documento aqui' }).click();
    await page.waitForURL(NEW_URL);
    await chooseFile(page, 'Planta.pdf');
    await proceed(page, BELONGS_QUESTION);

    await expect(page.getByLabel('A um imóvel')).toBeChecked();
    await expect(page.getByLabel('Qual imóvel?')).toHaveValue(PROPERTY_ID);
  });

  test('shows the documents of a contract on its page', async ({ page }) => {
    await page.goto(`/contracts/view?id=${SIGNED_CONTRACT_ID}`);

    const panel = page.locator('.panel', {
      has: page.getByRole('heading', { exact: true, name: 'Documentos' }),
    });

    await expect(panel.locator('.records__item')).toHaveText([/Contrato assinado\.pdf/]);
  });

  test('fits a phone without scrolling sideways', async ({ page }) => {
    expect(
      await fitsAPhone(page, [
        '/documents',
        '/documents/new',
        `/documents/new?recordType=contract&recordId=${SIGNED_CONTRACT_ID}&letterType=non_renewal`,
      ]),
    ).toBe(true);
  });
});
