import { expect, test } from '@playwright/test';

import { createBackend, error, mockApi } from './backend';
import type { Backend } from './backend';

const DESKTOP = { height: 800, width: 1280 };
const TABLET = { height: 1024, width: 820 };
const PHONE = { height: 844, width: 390 };

test.describe('application shell', () => {
  let backend: Backend;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();

    await mockApi(page, backend);
  });

  test('sends a visitor without a session to the sign-in page', async ({
    page,
  }) => {
    backend.signedIn = false;

    await page.goto('/dashboard');

    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Iniciar sessão' }),
    ).toBeVisible();
  });

  test('reports a wrong password and signs in with the right one', async ({
    page,
  }) => {
    backend.signedIn = false;

    await page.goto('/sign-in');
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.locator('.notice[role=alert]')).toHaveText(
      'Indique o email e a palavra-passe.',
    );

    await page.getByLabel('Email').fill('ana@example.test');
    await page.getByLabel('Palavra-passe').fill('wrong password');
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.locator('.notice[role=alert]')).toHaveText(
      'O email ou a palavra-passe estão incorretos.',
    );

    await page.getByLabel('Palavra-passe').fill('correct horse battery');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Painel' }),
    ).toBeVisible();
    await expect(page.getByText('ana@example.test')).toBeVisible();
  });

  test('shows the side navigation with labels on a desktop', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto('/dashboard');

    const navigation = page.getByRole('navigation', {
      name: 'Navegação principal',
    });

    await expect(navigation).toHaveCount(1);
    await expect(
      navigation.getByText('Imóveis', { exact: true }),
    ).toBeVisible();
    await expect(
      navigation.getByRole('link', { name: 'Painel' }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(navigation.getByRole('link')).toHaveText([
      'Painel',
      'Imóveis',
      'Contratos',
      'Pagamentos',
      'Despesas',
      'Manutenção',
      'Documentos',
      'Notificações',
      'Calendário',
      'Relatórios',
      'Atividade',
      'Definições',
    ]);
    await expect(navigation.getByText('Em breve').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mais' })).toBeHidden();
  });

  test('collapses the navigation to an icon rail on a tablet', async ({
    page,
  }) => {
    await page.setViewportSize(TABLET);
    await page.goto('/dashboard');

    const navigation = page.getByRole('navigation', {
      name: 'Navegação principal',
    });
    const settings = navigation.getByRole('link', { name: 'Definições' });
    const width = await navigation.evaluate(
      (element) => element.getBoundingClientRect().width,
    );

    expect(width).toBeLessThan(80);
    await expect(settings).toBeVisible();
    await expect(settings).toHaveAttribute('title', 'Definições');
    await expect(page.getByRole('button', { name: 'Mais' })).toBeHidden();

    await settings.click();

    await expect(page).toHaveURL(/\/settings$/);
  });

  test('uses bottom tabs and a sheet for the other areas on a phone', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/dashboard');

    const navigation = page.getByRole('navigation', {
      name: 'Navegação principal',
    });

    await expect(navigation).toHaveCount(1);
    await expect(
      navigation.getByRole('link', { name: 'Painel' }),
    ).toBeVisible();
    await expect(page.getByRole('dialog')).toBeHidden();

    await navigation.getByRole('button', { name: 'Mais' }).click();

    const sheet = page.getByRole('dialog', { name: 'Mais áreas' });

    await expect(sheet).toBeVisible();

    await page.keyboard.press('Escape');

    await expect(sheet).toBeHidden();

    await navigation.getByRole('button', { name: 'Mais' }).click();
    await sheet.getByRole('link', { name: 'Definições' }).click();

    await expect(page).toHaveURL(/\/settings$/);
    await expect(sheet).toBeHidden();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );

    expect(overflow).toBe(false);
  });

  test('switches account, applies its access, and remembers the choice', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto('/dashboard');

    const selector = page.getByLabel('Conta', { exact: true });
    const navigation = page.getByRole('navigation', {
      name: 'Navegação principal',
    });

    await expect(selector).toHaveValue('own');
    await expect(selector.getByRole('option')).toHaveText([
      'Conta sem nome (Proprietário)',
      'Casas da Ana (Membro)',
    ]);
    await expect(navigation.getByText('Pagamentos')).toBeVisible();

    await selector.selectOption('shared');

    await expect(navigation.getByText('Pagamentos')).toHaveCount(0);
    await expect(page.getByText('Casas da Ana', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('row', { name: 'Pagamentos Sem acesso' }),
    ).toBeVisible();
    await expect(
      page.getByRole('row', { name: 'Inquilinos Editor' }),
    ).toBeVisible();

    await page.reload();

    await expect(page.getByLabel('Conta', { exact: true })).toHaveValue(
      'shared',
    );
  });

  test('saves preferences and reports a failed save', async ({ page }) => {
    await page.goto('/settings');

    const preview = page.getByTestId('date-preview');

    await expect(preview).toHaveText('31/12/2026');

    await page.getByLabel('Formato de data').selectOption('YYYY-MM-DD');
    await page.getByLabel('Fuso horário').selectOption('Pacific/Kiritimati');

    await expect(preview).toHaveText('2027-01-01');

    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.getByRole('status')).toHaveText('Alterações guardadas.');
    expect(backend.requests.at(-1)).toEqual({
      body: {
        dateFormat: 'YYYY-MM-DD',
        locale: 'pt-PT',
        notifyOverdueRent: true,
        notifyRenewalReminders: true,
        theme: 'ledger',
        timeZone: 'Pacific/Kiritimati',
      },
      method: 'PATCH',
      path: '/me/preferences',
    });

    backend.failPreferences = true;

    await page.getByLabel('Formato de data').selectOption('DD/MM/YYYY');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.locator('.notice[role=alert]')).toHaveText(
      'Não foi possível concluir o pedido. Tente novamente.',
    );
    await expect(page.getByLabel('Formato de data')).toHaveValue('DD/MM/YYYY');

    await page.reload();

    await expect(page.getByLabel('Formato de data')).toHaveValue('YYYY-MM-DD');
  });

  test('lets the owner rename the account and tells a member why they cannot', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto('/settings');
    await page.getByRole('link', { name: 'Conta' }).click();

    await expect(page).toHaveURL(/\/settings\/account$/);

    const name = page.getByLabel('Nome da conta');

    await name.fill('   ');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.locator('.notice[role=alert]')).toHaveText(
      'Indique um nome com 1 a 100 caracteres.',
    );

    await name.fill('Casas do Porto');
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.getByRole('status')).toHaveText('Alterações guardadas.');
    await expect(
      page.getByLabel('Conta', { exact: true }).getByRole('option').first(),
    ).toHaveText('Casas do Porto (Proprietário)');

    await page.getByLabel('Conta', { exact: true }).selectOption('shared');

    await expect(page.getByLabel('Nome da conta')).toHaveCount(0);
    await expect(
      page.getByText(
        'Apenas o proprietário pode ver e alterar as definições da conta.',
      ),
    ).toBeVisible();
  });

  test('can be used with the keyboard alone', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.keyboard.press('Tab');

    const skip = page.getByRole('link', { name: 'Saltar para o conteúdo' });

    await expect(skip).toBeFocused();

    await page.keyboard.press('Enter');

    await expect(page.getByRole('main')).toBeFocused();

    await page.getByRole('link', { name: 'Painel' }).focus();

    const outline = await page
      .getByRole('link', { name: 'Painel' })
      .evaluate((element) => getComputedStyle(element).outlineStyle);

    expect(outline).toBe('solid');
  });

  test('signs out and forgets the selected account', async ({ page }) => {
    await page.goto('/dashboard');
    await page.getByLabel('Conta', { exact: true }).selectOption('shared');
    await page.getByRole('button', { name: 'Terminar sessão' }).click();

    await expect(page).toHaveURL(/\/sign-in$/);
    expect(
      await page.evaluate(() =>
        window.localStorage.getItem('rent-hub.account'),
      ),
    ).toBeNull();
    expect(backend.requests.at(-1)?.path).toBe('/auth/logout');
  });

  test('offers a retry when the session cannot be loaded', async ({ page }) => {
    await page.route('**/api/v1/accounts', (route) =>
      error(route, 500, 'INTERNAL_ERROR'),
    );
    await page.goto('/dashboard');

    await expect(page.locator('.notice[role=alert]')).toContainText(
      'Não foi possível carregar os seus dados.',
    );

    await page.unroute('**/api/v1/accounts');
    await page.getByRole('button', { name: 'Tentar novamente' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Painel' }),
    ).toBeVisible();
  });
});
