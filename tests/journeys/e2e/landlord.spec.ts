import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';
import type { Browser, Locator, Page } from '@playwright/test';
import {
  API_BASE_PATH,
  AccountRoleEnum,
  EmailLinkPathEnum,
  HttpStatusEnum,
} from '@rent-hub/contracts';
import type { AccountListResponse, DocumentListResponse } from '@rent-hub/contracts';

import { JourneyTagEnum } from './journey-tags';

/*
 * The website against the real API, once in workerd on an empty D1 database and once on the Node
 * server with an empty SQLite database. Nothing here answers requests inside the browser: every
 * page reads and writes through the API.
 */

const PASSWORD = 'a long synthetic passphrase';

const OWNER_EMAIL = 'owner@journey.example.test';

const STRANGER_EMAIL = 'stranger@journey.example.test';

const MEMBER_EMAIL = 'member@journey.example.test';

const PROPERTY_NAME = 'Casa do Teste';

const TENANT_NAME = 'Inês Sintética';

const SPARE_PROPERTY_NAME = 'Casa Sem Contrato';

const ROOM_NAME = 'Quarto do Ensaio';

const DOCUMENT_NAME = 'Caderneta do Ensaio';

const DOCUMENT_FILE = {
  buffer: Buffer.from('%PDF-1.7 synthetic journey document'),
  mimeType: 'application/pdf',
  name: 'caderneta.pdf',
};

const DOCUMENTS_UNAVAILABLE = 'Ainda não é possível guardar documentos';

const VERIFICATION_LINK = emailLink(EmailLinkPathEnum.VERIFY_EMAIL);

const INVITATION_LINK = emailLink(EmailLinkPathEnum.ACCEPT_INVITATION);

const PROPERTY_URL = /\/properties\/view\/?\?id=/;

const CONTRACT_URL = /\/contracts\/view\/?\?id=/;

const RENT_AMOUNT = '450';

const EXPENSE_AMOUNT = '80';

// The property the owner creates; the stranger must not see it.
let propertyPath = '';

/** Matches the link to a page of the website, with its token, in an email. */
function emailLink(pagePath: string): RegExp {
  return new RegExp(String.raw`https?://\S+${pagePath}#token=\S+`);
}

/** The latest email the API sent to an address, from the journey outbox. */
async function latestEmail(page: Page, email: string): Promise<string> {
  const outbox = await page.request.get(`/api/test-outbox?to=${encodeURIComponent(email)}`);

  expect(outbox.ok()).toBe(true);

  return outbox.text();
}

/** The link of the given kind in the latest email sent to an address. */
async function linkFromEmail(page: Page, email: string, pattern: RegExp): Promise<string> {
  const [link] = pattern.exec(await latestEmail(page, email)) ?? [];

  expect(link).toBeDefined();

  return link ?? '';
}

/** A fresh browser, so that each person has their own session. */
async function openBrowser(browser: Browser): Promise<Page> {
  const context = await browser.newContext();

  return context.newPage();
}

/** The account the signed-in user has with the given role, read from the API. */
async function accountId(page: Page, role: string): Promise<string> {
  const response = await page.request.get(`${API_BASE_PATH}/accounts`);
  const accounts: AccountListResponse = await response.json();
  const account = accounts.data.find((candidate) => candidate.role === role);

  expect(account).toBeDefined();

  return account?.id ?? '';
}

function item(scope: Locator, name: string): Locator {
  return scope.locator('.people__item', { hasText: name });
}

/** The date of today, or of a day relative to it, as the date fields expect it. */
function isoDate(date: Date): string {
  return date.toISOString().slice(0, 'yyyy-mm-dd'.length);
}

function monthStart(offsetMonths: number): Date {
  const today = new Date();

  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offsetMonths, 1));
}

function panel(page: Page, title: string): Locator {
  return page.locator('.panel', {
    has: page.getByRole('heading', { exact: true, name: title }),
  });
}

/** Answers a step and expects the next question. */
async function proceed(page: Page, question: string): Promise<void> {
  const continueButton = page.getByRole('button', { name: 'Continuar' });

  await continueButton.click();
  await expect(page.getByRole('heading', { name: question })).toBeVisible();
}

/** Registers through the website and follows the link from the email the API sent. */
async function register(page: Page, email: string): Promise<void> {
  await page.goto('/register');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Palavra-passe', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByRole('status')).toBeVisible();
  await page.goto(await linkFromEmail(page, email, VERIFICATION_LINK));
  await expect(page.getByRole('status')).toContainText('confirmado');
}

/** Adds a property through the form and returns the path of its page. */
async function addProperty(page: Page, name: string): Promise<string> {
  await page.goto('/properties/new');
  await page.getByLabel('Nome do imóvel').fill(name);
  await page.getByLabel('Morada (rua ou avenida)').fill('Rua do Ensaio');
  await page.getByLabel('Código postal').fill('1000-001');
  await page.getByLabel('Localidade').fill('Lisboa');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.waitForURL(PROPERTY_URL);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);

  const url = new URL(page.url());

  return `${url.pathname}${url.search}`;
}

/** Downloads the test document from the documents page and expects the saved file, unchanged. */
async function downloadsTheDocument(page: Page): Promise<void> {
  const download = page.waitForEvent('download');

  await page.getByRole('button', { name: `Descarregar ${DOCUMENT_NAME}` }).click();

  const file = await download;

  expect(file.suggestedFilename()).toBe(`${DOCUMENT_NAME}.pdf`);
  expect(await readFile(await file.path())).toEqual(DOCUMENT_FILE.buffer);
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Palavra-passe', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/dashboard\/?$/);
}

test.describe.configure({ mode: 'serial' });

test('a landlord goes from registration to the first rent and expense', async ({ page }) => {
  await test.step('registers, confirms the email, and signs in', async () => {
    await register(page, OWNER_EMAIL);
    await signIn(page, OWNER_EMAIL);
  });

  await test.step('adds a property', async () => {
    propertyPath = await addProperty(page, PROPERTY_NAME);
  });

  await test.step('adds a tenant to the property', async () => {
    const tenants = panel(page, 'Inquilinos');

    await tenants.getByLabel('Nome do inquilino').fill(TENANT_NAME);
    await tenants.getByRole('button', { name: 'Adicionar inquilino' }).click();

    await expect(tenants.getByText(TENANT_NAME)).toBeVisible();
  });

  await test.step('creates and signs a contract for the whole property', async () => {
    const start = monthStart(0);
    const end = new Date(monthStart(12).getTime() - 1);

    await page.goto('/contracts/new');
    await page.getByLabel('Imóvel', { exact: true }).selectOption({
      label: PROPERTY_NAME,
    });
    await proceed(page, 'De quando a quando?');
    await page.getByLabel('Data de início').fill(isoDate(start));
    await page.getByLabel('Data de fim').fill(isoDate(end));
    await proceed(page, 'Quem assina o contrato?');
    await page.getByLabel(TENANT_NAME).check();
    await proceed(page, 'Quanto é a renda?');
    await page.getByLabel('Renda', { exact: true }).fill(RENT_AMOUNT);
    await proceed(page, 'Quem mais vai viver no espaço?');
    await proceed(page, 'O contrato renova-se?');
    await page.getByLabel('Não se renova').check();
    await page.getByRole('button', { name: 'Guardar rascunho' }).click();
    await page.waitForURL(CONTRACT_URL);

    await page.getByRole('button', { name: 'Assinar contrato' }).click();

    await expect(page.getByRole('status').first()).toContainText('Contrato assinado.');
  });

  await test.step('creates the rents and records the first payment', async () => {
    await page.goto(`/payments/view${new URL(page.url()).search}`);
    await page
      .getByRole('button', { name: 'Criar as rendas do contrato de uma vez' })
      .first()
      .click();
    await proceed(page, 'Em que dia vence a renda?');
    await page.getByLabel('Dia do mês em que a renda vence').fill('8');
    await proceed(page, 'Confira as rendas antes de as criar');
    await page.getByRole('button', { exact: true, name: 'Criar as rendas' }).click();

    await expect(page.getByRole('status').first()).toHaveText('Rendas criadas: 12.');

    await page.getByRole('button', { name: 'Registar um recebimento' }).click();
    await page.getByLabel('Valor recebido').fill(RENT_AMOUNT);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await proceed(page, 'Está tudo certo?');
    await page.getByRole('button', { name: 'Guardar recebimento' }).click();

    await expect(page.getByRole('status').first()).toHaveText('Recebimento guardado.');
  });

  await test.step('records an expense', async () => {
    await page.goto('/expenses/new');
    await proceed(page, 'Que tipo de despesa foi?');
    await page.getByLabel('Seguros').check();
    await proceed(page, 'Quanto foi e em que data?');
    await page.getByLabel('Valor da despesa').fill(EXPENSE_AMOUNT);
    await page.getByRole('button', { name: 'Registar uma despesa' }).click();

    await expect(page.getByRole('heading', { name: 'A despesa foi registada.' })).toBeVisible();
  });

  await test.step('sees the contract and rent on the dashboard', async () => {
    await page.goto('/dashboard');

    await expect(page.getByText(PROPERTY_NAME).first()).toBeVisible();
  });
});

test('another landlord cannot see the first landlord’s records', async ({ page }) => {
  await register(page, STRANGER_EMAIL);
  await signIn(page, STRANGER_EMAIL);

  await page.goto('/properties');
  await expect(page.getByText(PROPERTY_NAME)).toHaveCount(0);

  await page.goto(propertyPath);
  await expect(page.locator('.notice[role=alert]')).toHaveText(
    'Este registo não existe ou foi eliminado.',
  );
  await expect(page.getByText(PROPERTY_NAME)).toHaveCount(0);
});

test('an invited member sees only the areas the owner gave them', async ({ browser }) => {
  const owner = await openBrowser(browser);
  const member = await openBrowser(browser);

  await test.step('the owner invites a member with no access to tenants', async () => {
    await signIn(owner, OWNER_EMAIL);
    await owner.goto('/settings/members');

    const form = owner.locator('form', { hasText: 'Convidar uma pessoa' });

    await form.getByLabel('Email').fill(MEMBER_EMAIL);
    await form.getByRole('group', { name: 'Inquilinos' }).getByLabel('Sem acesso').check();
    await form.getByRole('button', { name: 'Enviar convite' }).click();

    await expect(owner.getByRole('status')).toHaveText('Convite enviado.');
  });

  await test.step('the member registers and accepts the invitation', async () => {
    // The outbox keeps only the latest email, and registering sends another one.
    const invitation = await linkFromEmail(owner, MEMBER_EMAIL, INVITATION_LINK);

    await register(member, MEMBER_EMAIL);
    await signIn(member, MEMBER_EMAIL);
    await member.goto(invitation);

    await expect(member.locator('.notice[role=status]')).toHaveText(
      'Convite aceite. Já tem acesso à conta.',
    );

    await member.getByRole('link', { name: 'Abrir a conta' }).click();
    await member.waitForURL(/\/dashboard\/?$/);
  });

  await test.step('the member reads the property but cannot change it', async () => {
    await member.goto(propertyPath);

    await expect(member.getByRole('heading', { level: 1 })).toHaveText(PROPERTY_NAME);
    await expect(member.getByRole('link', { exact: true, name: 'Alterar' })).toHaveCount(0);
    await expect(member.getByRole('button', { exact: true, name: 'Eliminar' })).toHaveCount(0);
  });

  await test.step('the member is refused the tenants, on the page and by the API', async () => {
    await expect(panel(member, 'Inquilinos')).toContainText('Não tem acesso à área de inquilinos');
    await expect(member.getByText(TENANT_NAME)).toHaveCount(0);

    const account = await accountId(member, AccountRoleEnum.MEMBER);
    const tenants = await member.request.get(`${API_BASE_PATH}/accounts/${account}/tenants`);

    expect(tenants.status()).toBe(HttpStatusEnum.FORBIDDEN);
  });
});

test('the owner restores what was archived or deleted', async ({ page }) => {
  const rooms = panel(page, 'Quartos para arrendar');

  await test.step('archives a property without a contract and restores it', async () => {
    await signIn(page, OWNER_EMAIL);
    await addProperty(page, SPARE_PROPERTY_NAME);
    await page.getByRole('button', { exact: true, name: 'Arquivar' }).first().click();
    await page
      .getByRole('dialog', { name: 'Arquivar imóvel' })
      .getByRole('button', { name: 'Arquivar imóvel' })
      .click();

    await expect(page.getByText('Imóvel arquivado.')).toBeVisible();

    await page.getByRole('button', { name: 'Restaurar do arquivo' }).click();

    await expect(page.getByText('Imóvel restaurado.')).toBeVisible();
  });

  // Rooms of a property under contract cannot be archived, so this uses the spare property.
  await test.step('adds a room, archives it and restores it', async () => {
    await rooms.getByLabel('Nome do quarto').fill(ROOM_NAME);
    await rooms.getByRole('button', { name: 'Adicionar quarto' }).click();

    await expect(page.getByText('Quarto guardado.')).toBeVisible();

    await rooms.getByRole('button', { name: `Arquivar: ${ROOM_NAME}` }).click();

    await expect(item(rooms, ROOM_NAME)).toContainText('Arquivado');

    await rooms.getByRole('button', { name: `Restaurar: ${ROOM_NAME}` }).click();

    await expect(item(rooms, ROOM_NAME)).not.toContainText('Arquivado');
  });

  await test.step('deletes the room', async () => {
    await rooms.getByRole('button', { name: `Eliminar: ${ROOM_NAME}` }).click();
    await page
      .getByRole('dialog', { name: 'Eliminar quarto' })
      .getByRole('button', { name: 'Eliminar quarto' })
      .click();

    await expect(item(rooms, ROOM_NAME)).toHaveCount(0);
  });

  await test.step('recovers the deleted room from the deleted items', async () => {
    const propertyUrl = page.url();

    await page.goto('/deleted-items');
    await page.getByRole('button', { name: `Recuperar: ${ROOM_NAME}` }).click();

    await expect(page.getByRole('status')).toContainText(`Recuperado: ${ROOM_NAME}`);

    await page.goto(propertyUrl);

    await expect(item(rooms, ROOM_NAME)).toBeVisible();
  });
});

test(
  'the owner saves a document, and only they can read it',
  { tag: JourneyTagEnum.UPLOADS_ON },
  async ({ browser, page }) => {
    let contentPath = '';

    await test.step('saves a document of the property', async () => {
      await signIn(page, OWNER_EMAIL);
      await page.goto('/documents/new');
      await page.getByLabel('Ficheiro').setInputFiles(DOCUMENT_FILE);
      await proceed(page, 'A que pertence este documento?');
      await page.getByLabel('A um imóvel').check();
      await page.getByLabel('Qual imóvel?').selectOption({ label: PROPERTY_NAME });
      await proceed(page, 'Com que nome fica guardado?');
      await page.getByLabel('Nome do documento').fill(DOCUMENT_NAME);
      await page.getByRole('button', { name: 'Guardar um documento' }).click();

      await expect(page.getByRole('heading', { name: 'O documento foi guardado.' })).toBeVisible();
    });

    await test.step('downloads the same file', async () => {
      await page.goto('/documents');
      await downloadsTheDocument(page);
    });

    await test.step('another landlord is refused the file', async () => {
      const documentsPath = `${API_BASE_PATH}/accounts/${await accountId(page, AccountRoleEnum.OWNER)}/documents`;
      const response = await page.request.get(documentsPath);
      const documents: DocumentListResponse = await response.json();

      contentPath = `${documentsPath}/${documents.data[0].id}/content`;

      const owned = await page.request.get(contentPath);

      expect(owned.status()).toBe(HttpStatusEnum.OK);

      const stranger = await openBrowser(browser);

      await signIn(stranger, STRANGER_EMAIL);

      const refused = await stranger.request.get(contentPath);

      expect(refused.status()).toBe(HttpStatusEnum.NOT_FOUND);
    });

    await test.step('deletes the document, which can no longer be read', async () => {
      await page.getByRole('link', { name: `Alterar ${DOCUMENT_NAME}` }).click();
      await page.getByRole('button', { name: 'Apagar documento' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Apagar documento' }).click();

      await expect(page.locator('.form__status')).toHaveText('O documento foi apagado.');

      const deleted = await page.request.get(contentPath);

      expect(deleted.status()).toBe(HttpStatusEnum.NOT_FOUND);
    });

    await test.step('recovers the document and downloads it again', async () => {
      await page.goto('/deleted-items');
      await page.getByRole('button', { name: `Recuperar: ${DOCUMENT_NAME}` }).click();

      await expect(page.getByRole('status')).toContainText(`Recuperado: ${DOCUMENT_NAME}`);

      await page.goto('/documents');
      await downloadsTheDocument(page);
    });
  },
);

test(
  'the owner is told that documents cannot be saved yet',
  { tag: JourneyTagEnum.UPLOADS_OFF },
  async ({ page }) => {
    await signIn(page, OWNER_EMAIL);
    await page.goto('/documents/new');

    await expect(page.getByRole('heading', { name: DOCUMENTS_UNAVAILABLE })).toBeVisible();
    await expect(page.getByLabel('Ficheiro')).toHaveCount(0);
  },
);
