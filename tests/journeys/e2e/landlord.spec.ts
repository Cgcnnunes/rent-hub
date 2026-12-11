import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/*
 * The website against the real API in workerd, on an empty D1 database. Nothing here answers
 * requests inside the browser: every page reads and writes through the API.
 */

const PASSWORD = 'a long synthetic passphrase';

const OWNER_EMAIL = 'owner@journey.example.test';

const STRANGER_EMAIL = 'stranger@journey.example.test';

const PROPERTY_NAME = 'Casa do Teste';

const TENANT_NAME = 'Inês Sintética';

const VERIFICATION_LINK = /https?:\/\/\S+#token=\S+/;

const PROPERTY_URL = /\/properties\/view\/?\?id=/;

const CONTRACT_URL = /\/contracts\/view\/?\?id=/;

const RENT_AMOUNT = '450';

const EXPENSE_AMOUNT = '80';

// The property the owner creates; the stranger must not see it.
let propertyPath = '';

/** The date of today, or of a day relative to it, as the date fields expect it. */
function isoDate(date: Date): string {
  return date.toISOString().slice(0, 'yyyy-mm-dd'.length);
}

function monthStart(offsetMonths: number): Date {
  const today = new Date();

  return new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offsetMonths, 1),
  );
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

  const outbox = await page.request.get(
    `/api/test-outbox?to=${encodeURIComponent(email)}`,
  );

  expect(outbox.ok()).toBe(true);

  const [link] = VERIFICATION_LINK.exec(await outbox.text()) ?? [];

  expect(link).toBeDefined();

  await page.goto(link ?? '');
  await expect(page.getByRole('status')).toContainText('confirmado');
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Palavra-passe', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/\/dashboard\/?$/);
}

test.describe.configure({ mode: 'serial' });

test('a landlord goes from registration to the first rent and expense', async ({
  page,
}) => {
  await test.step('registers, confirms the email, and signs in', async () => {
    await register(page, OWNER_EMAIL);
    await signIn(page, OWNER_EMAIL);
  });

  await test.step('adds a property', async () => {
    await page.goto('/properties/new');
    await page.getByLabel('Nome do imóvel').fill(PROPERTY_NAME);
    await page.getByLabel('Morada (rua ou avenida)').fill('Rua do Ensaio');
    await page.getByLabel('Código postal').fill('1000-001');
    await page.getByLabel('Localidade').fill('Lisboa');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.waitForURL(PROPERTY_URL);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      PROPERTY_NAME,
    );

    const url = new URL(page.url());

    propertyPath = `${url.pathname}${url.search}`;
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

    await expect(page.getByRole('status').first()).toContainText(
      'Contrato assinado.',
    );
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
    await page
      .getByRole('button', { exact: true, name: 'Criar as rendas' })
      .click();

    await expect(page.getByRole('status').first()).toHaveText(
      'Rendas criadas: 12.',
    );

    await page.getByRole('button', { name: 'Registar um recebimento' }).click();
    await page.getByLabel('Valor recebido').fill(RENT_AMOUNT);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await proceed(page, 'Está tudo certo?');
    await page.getByRole('button', { name: 'Guardar recebimento' }).click();

    await expect(page.getByRole('status').first()).toHaveText(
      'Recebimento guardado.',
    );
  });

  await test.step('records an expense', async () => {
    await page.goto('/expenses/new');
    await proceed(page, 'Que tipo de despesa foi?');
    await page.getByLabel('Seguros').check();
    await proceed(page, 'Quanto foi e em que data?');
    await page.getByLabel('Valor da despesa').fill(EXPENSE_AMOUNT);
    await page.getByRole('button', { name: 'Registar uma despesa' }).click();

    await expect(
      page.getByRole('heading', { name: 'A despesa foi registada.' }),
    ).toBeVisible();
  });

  await test.step('sees the contract and rent on the dashboard', async () => {
    await page.goto('/dashboard');

    await expect(page.getByText(PROPERTY_NAME).first()).toBeVisible();
  });
});

test('another landlord cannot see the first landlord’s records', async ({
  page,
}) => {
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
