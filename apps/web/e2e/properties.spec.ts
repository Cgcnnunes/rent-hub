import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { access, createBackend, mockApi } from './backend';
import type { Backend } from './backend';
import {
  ARCHIVED_PROPERTY_ID,
  PROPERTY_ID,
  createPortfolio,
  mockPortfolio,
} from './portfolio-backend';
import type { Portfolio } from './portfolio-backend';

const ALERT = '.notice[role=alert]';
const PROPERTY_NAME = 'Apartamento da Baixa';
const ARCHIVED_NAME = 'Garagem antiga';
const TENANT_NAME = 'Maria Santos';
const OTHER_TENANT_NAME = 'Bruno Costa';
const ROOM_NAME = 'Quarto azul';
const VIEW_URL = new RegExp(`/properties/view/?\\?id=${PROPERTY_ID}$`);
const PHONE = { height: 800, width: 390 };

function panel(page: Page, title: string): Locator {
  return page.locator('.panel', {
    has: page.getByRole('heading', { exact: true, name: title }),
  });
}

function item(scope: Locator, name: string): Locator {
  return scope.locator('.people__item', { hasText: name });
}

function sent(portfolio: Portfolio, method: string, path: string) {
  return portfolio.requests.filter(
    (request) => request.method === method && request.path === path,
  );
}

async function openProperty(page: Page, id = PROPERTY_ID): Promise<void> {
  await page.goto(`/properties/view?id=${id}`);
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(
    'Imóveis',
  );
}

test.describe('properties, rooms and tenants', () => {
  let backend: Backend;
  let portfolio: Portfolio;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();
    portfolio = createPortfolio();

    await mockApi(page, backend);
    await mockPortfolio(page, portfolio);
  });

  test('reaches the list from the navigation and opens a property', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('link', { name: 'Imóveis' })
      .click();
    await page.waitForURL(/\/properties\/?$/);

    await expect(page.getByRole('row', { name: PROPERTY_NAME })).toContainText(
      'Lisboa',
    );
    await expect(page.getByText(ARCHIVED_NAME)).toHaveCount(0);

    await page.getByRole('link', { name: PROPERTY_NAME }).click();
    await page.waitForURL(VIEW_URL);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      PROPERTY_NAME,
    );

    const details = panel(page, 'Dados do imóvel');

    await expect(details).toContainText('Rua das Flores 12, 3.º Esq.');
    await expect(details).toContainText('1100-200');
    await expect(details).toContainText('Apartamento');
    await expect(details).toContainText('82,5 m²');
    await expect(details).toContainText('Não indicado');
    await expect(panel(page, 'Quartos para arrendar')).toContainText(ROOM_NAME);
    await expect(panel(page, 'Inquilinos')).toContainText(TENANT_NAME);
    await expect(panel(page, 'Inquilinos')).toContainText(
      'maria@example.test · 912345678',
    );
  });

  test('keeps the list readable on a phone', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/properties');

    await expect(page.getByRole('link', { name: PROPERTY_NAME })).toBeVisible();
    await expect(
      page.getByRole('columnheader', { name: 'Localidade' }),
    ).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Tipo' })).toBeHidden();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });

  test('shows archived properties in their own list', async ({ page }) => {
    await page.goto('/properties');
    await page.getByRole('link', { name: 'Arquivados' }).click();
    await page.waitForURL(/\/properties\/archived\/?$/);

    await expect(page.getByRole('link', { name: ARCHIVED_NAME })).toBeVisible();
    await expect(page.getByText(PROPERTY_NAME)).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Arquivados' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  test('adds a property after pointing at the fields to correct', async ({
    page,
  }) => {
    await page.goto('/properties');
    await page.getByRole('link', { name: 'Adicionar imóvel' }).click();
    await page.waitForURL(/\/properties\/new\/?$/);

    await page.getByLabel('Código postal').fill('1234');
    await page.getByLabel('Área (opcional)').fill('abc');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'Verifique os campos assinalados e tente novamente.',
    );
    await expect(page.getByLabel('Nome do imóvel')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(page.getByText('Use o formato 1234-567.')).toBeVisible();
    await expect(page.getByText('Este campo é obrigatório.')).toHaveCount(3);
    expect(
      portfolio.requests.some((request) => request.method === 'POST'),
    ).toBe(false);

    await page.getByLabel('Nome do imóvel').fill('Casa da Praia');
    await page.getByLabel('Morada (rua ou avenida)').fill('Avenida do Mar');
    await page.getByLabel('Código postal').fill('2750-001');
    await page.getByLabel('Localidade').fill('Cascais');
    await page.getByLabel('Tipo de imóvel (opcional)').selectOption('house');
    await page.getByLabel('Área (opcional)').fill('120,5');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Casa da Praia',
    );
    expect(
      sent(portfolio, 'POST', '/accounts/own/properties')[0]?.body,
    ).toEqual({
      address: 'Avenida do Mar',
      areaSquareMeters: 120.5,
      bedrooms: null,
      buildingNumber: null,
      floorDoor: null,
      locality: 'Cascais',
      name: 'Casa da Praia',
      notes: null,
      postalCode: '2750-001',
      type: 'house',
    });
  });

  test('changes a property', async ({ page }) => {
    await openProperty(page);
    await page.getByRole('link', { exact: true, name: 'Alterar' }).click();
    await page.waitForURL(/\/properties\/edit\/?\?id=/);

    await expect(page.getByLabel('Área (opcional)')).toHaveValue('82,5');

    await page.getByLabel('Nome do imóvel').fill('Apartamento do Chiado');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.waitForURL(VIEW_URL);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Apartamento do Chiado',
    );
  });

  test('archives a property after confirmation and restores it', async ({
    page,
  }) => {
    await openProperty(page);
    await page
      .getByRole('button', { exact: true, name: 'Arquivar' })
      .first()
      .click();

    const dialog = page.getByRole('dialog', { name: 'Arquivar imóvel' });

    await expect(dialog).toContainText('Nada é apagado');

    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    await expect(dialog).toBeHidden();
    expect(
      sent(
        portfolio,
        'POST',
        `/accounts/own/properties/${PROPERTY_ID}/archive`,
      ),
    ).toHaveLength(0);

    await page
      .getByRole('button', { exact: true, name: 'Arquivar' })
      .first()
      .click();
    await dialog.getByRole('button', { name: 'Arquivar imóvel' }).click();

    await expect(page.getByText('Imóvel arquivado.')).toBeVisible();
    await expect(
      page.getByText('Este imóvel está arquivado e não pode ser alterado.'),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { exact: true, name: 'Alterar' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Adicionar quarto' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Adicionar inquilino' }),
    ).toHaveCount(0);

    await page.getByRole('button', { name: 'Restaurar do arquivo' }).click();

    await expect(page.getByText('Imóvel restaurado.')).toBeVisible();
    await expect(
      page.getByRole('link', { exact: true, name: 'Alterar' }),
    ).toBeVisible();
  });

  test('explains why a property cannot be deleted, then deletes it', async ({
    page,
  }) => {
    portfolio.deletionBlock = 'ACTIVE_COMMITMENTS';

    await openProperty(page);
    await page
      .getByRole('button', { exact: true, name: 'Eliminar' })
      .first()
      .click();

    const dialog = page.getByRole('dialog', { name: 'Eliminar imóvel' });

    await dialog.getByRole('button', { name: 'Eliminar imóvel' }).click();

    await expect(dialog.locator(ALERT)).toBeVisible();
    await expect(dialog).toBeVisible();

    portfolio.deletionBlock = null;

    await dialog.getByRole('button', { name: 'Eliminar imóvel' }).click();
    await page.waitForURL(/\/properties\/?$/);

    await expect(page.getByText(PROPERTY_NAME)).toHaveCount(0);
  });

  test('adds, renames, archives and deletes a room', async ({ page }) => {
    await openProperty(page);

    const rooms = panel(page, 'Quartos para arrendar');

    await rooms.getByLabel('Nome do quarto').fill(ROOM_NAME);
    await rooms.getByRole('button', { name: 'Adicionar quarto' }).click();

    await expect(rooms.locator(ALERT)).toHaveText(
      'Este imóvel já tem um quarto com esse nome.',
    );

    await rooms.getByLabel('Nome do quarto').fill('Quarto verde');
    await rooms.getByRole('button', { name: 'Adicionar quarto' }).click();

    await expect(item(rooms, 'Quarto verde')).toBeVisible();
    await expect(page.getByText('Quarto guardado.')).toBeVisible();
    await expect(rooms.getByLabel('Nome do quarto')).toHaveValue('');

    await rooms
      .getByRole('button', { name: 'Mudar o nome: Quarto verde' })
      .click();
    await item(rooms, 'Quarto verde')
      .getByLabel('Nome do quarto')
      .fill('Suite');
    await item(rooms, 'Quarto verde')
      .getByRole('button', { name: 'Guardar' })
      .click();

    await expect(item(rooms, 'Suite')).toBeVisible();

    await rooms.getByRole('button', { name: 'Arquivar: Suite' }).click();

    await expect(item(rooms, 'Suite')).toContainText('Arquivado');

    await rooms.getByRole('button', { name: 'Restaurar: Suite' }).click();

    await expect(item(rooms, 'Suite')).not.toContainText('Arquivado');

    await rooms.getByRole('button', { name: 'Eliminar: Suite' }).click();
    await page
      .getByRole('dialog', { name: 'Eliminar quarto' })
      .getByRole('button', { name: 'Eliminar quarto' })
      .click();

    await expect(item(rooms, 'Suite')).toHaveCount(0);
    await expect(item(rooms, ROOM_NAME)).toBeVisible();
  });

  test('adds an existing tenant and a new tenant, then removes one', async ({
    page,
  }) => {
    await openProperty(page);

    const tenants = panel(page, 'Inquilinos');

    await expect(tenants.getByLabel('Inquilino', { exact: true })).toHaveValue(
      'tenant-2',
    );

    await tenants.getByRole('button', { name: 'Adicionar inquilino' }).click();

    await expect(item(tenants, OTHER_TENANT_NAME)).toBeVisible();
    await expect(
      page.getByText('Inquilino adicionado ao imóvel.'),
    ).toBeVisible();
    await expect(
      tenants.getByText('Não há outros inquilinos na conta.'),
    ).toBeHidden();

    await tenants.getByLabel('Criar um inquilino novo').check();
    await tenants.getByLabel('NIF (opcional)').fill('123456780');
    await tenants.getByRole('button', { name: 'Adicionar inquilino' }).click();

    await expect(tenants.getByText('Este campo é obrigatório.')).toBeVisible();
    await expect(
      tenants.getByText('O NIF tem 9 algarismos. Verifique se está correto.'),
    ).toBeVisible();

    await tenants.getByLabel('Nome do inquilino').fill('Carla Dias');
    await tenants.getByLabel('NIF (opcional)').fill('123456789');
    await tenants.getByRole('button', { name: 'Adicionar inquilino' }).click();

    await expect(item(tenants, 'Carla Dias')).toBeVisible();
    expect(
      sent(
        portfolio,
        'POST',
        `/accounts/own/properties/${PROPERTY_ID}/tenants`,
      ).map((request) => request.body),
    ).toEqual([
      { tenantId: 'tenant-2' },
      { email: null, name: 'Carla Dias', nif: '123456789', phone: null },
    ]);

    await tenants
      .getByRole('button', { name: `Retirar do imóvel: ${TENANT_NAME}` })
      .click();
    await page
      .getByRole('dialog', { name: 'Retirar inquilino do imóvel' })
      .getByRole('button', { name: 'Retirar inquilino do imóvel' })
      .click();

    await expect(item(tenants, TENANT_NAME)).toHaveCount(0);
    await expect(page.getByText('Inquilino retirado do imóvel.')).toBeVisible();
    await expect(tenants.getByLabel('Inquilino', { exact: true })).toHaveValue(
      'tenant-1',
    );
  });

  test('changes a tenant and returns to the property', async ({ page }) => {
    await openProperty(page);
    await page.getByRole('link', { name: `Alterar: ${TENANT_NAME}` }).click();
    await page.waitForURL(/\/properties\/tenant\/?\?id=tenant-1&property=/);

    await page.getByLabel('Email (opcional)').fill('not an email');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(
      page.getByText('Indique um endereço de email válido.'),
    ).toBeVisible();

    await page.getByLabel('Email (opcional)').fill('');
    await page.getByLabel('Nome do inquilino').fill('Maria Santos Silva');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.waitForURL(VIEW_URL);

    await expect(panel(page, 'Inquilinos')).toContainText('Maria Santos Silva');
  });

  test('lets a viewer read without offering changes', async ({ page }) => {
    backend.accounts = [
      {
        access: access('viewer', { tenants: 'no_access' }),
        id: 'own',
        name: null,
        role: 'member',
      },
    ];

    await page.goto('/properties');

    await expect(page.getByRole('link', { name: PROPERTY_NAME })).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Adicionar imóvel' }),
    ).toHaveCount(0);

    await openProperty(page);

    await expect(panel(page, 'Dados do imóvel')).toContainText('Lisboa');
    await expect(page.getByRole('main').getByRole('button')).toHaveCount(0);
    await expect(
      page.getByRole('link', { exact: true, name: 'Alterar' }),
    ).toHaveCount(0);
    await expect(panel(page, 'Inquilinos')).toContainText(
      'Não tem acesso à área de inquilinos',
    );
    expect(
      portfolio.requests.some((request) => request.path.endsWith('/tenants')),
    ).toBe(false);
  });

  test('says when a property does not exist', async ({ page }) => {
    await page.goto('/properties/view?id=missing');

    await expect(page.locator(ALERT)).toHaveText(
      'Este registo não existe ou foi eliminado.',
    );
    await expect(
      page.getByRole('link', { name: 'Voltar à lista de imóveis' }),
    ).toBeVisible();
  });

  test('keeps an archived property read-only', async ({ page }) => {
    await openProperty(page, ARCHIVED_PROPERTY_ID);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      ARCHIVED_NAME,
    );
    await expect(
      page.getByRole('button', { name: 'Restaurar do arquivo' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { exact: true, name: 'Eliminar' }),
    ).toHaveCount(0);
  });
});
