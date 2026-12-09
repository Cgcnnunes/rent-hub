import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import {
  GOOD_TOKEN,
  PASSWORD,
  UNVERIFIED_PASSWORD,
  USER_EMAIL,
  createBackend,
  mockApi,
} from './backend';
import type { Backend } from './backend';
import { ALERT } from './fixtures';

const NEW_PASSWORD = 'a brand new passphrase';
const SHORT_PASSWORD = 'too short';
const STATUS = '.notice[role=status]';
const RATE_LIMITED = { code: 'RATE_LIMITED', status: 429 };
const RATE_LIMITED_TEXT =
  'Demasiados pedidos. Aguarde um pouco e tente novamente.';
const NETWORK_TEXT =
  'Sem ligação ao servidor. Verifique a rede e tente novamente.';
const INVALID_LINK_TEXT = 'Esta ligação é inválida ou já expirou.';
const PASSWORD_RULE_TEXT =
  'A palavra-passe tem de ter entre 12 e 128 caracteres.';
const RESENT_TEXT =
  'Se o endereço ainda precisar de confirmação, enviámos uma nova ligação.';

function password(page: Page, name = 'Palavra-passe') {
  return page.getByLabel(name, { exact: true });
}

function sent(backend: Backend, path: string) {
  return backend.requests.filter((request) => request.path === path);
}

test.describe('registration, verification and password pages', () => {
  let backend: Backend;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();
    backend.signedIn = false;

    await mockApi(page, backend);
  });

  test('links the sign-in page to registration and recovery', async ({
    page,
  }) => {
    await page.goto('/sign-in');
    await page.getByRole('link', { name: 'Criar conta' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Criar conta' }),
    ).toBeVisible();

    await page.getByRole('link', { name: /Iniciar sessão/ }).click();
    await page
      .getByRole('link', { name: 'Esqueceu-se da palavra-passe?' })
      .click();

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Recuperar a palavra-passe',
      }),
    ).toBeVisible();
  });

  test('registers and always shows the same result', async ({ page }) => {
    await page.goto('/register');
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'Indique o seu endereço de email.',
    );

    await page.getByLabel('Email').fill(` ${USER_EMAIL} `);
    await password(page).fill(SHORT_PASSWORD);
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.locator(ALERT)).toHaveText(PASSWORD_RULE_TEXT);
    expect(backend.requests).toHaveLength(0);

    await password(page).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.locator(STATUS)).toHaveText(
      'Enviámos uma mensagem para o endereço indicado. Siga as instruções que ela contém para continuar.',
    );
    expect(sent(backend, '/auth/register')).toEqual([
      {
        body: { email: USER_EMAIL, password: NEW_PASSWORD },
        method: 'POST',
        path: '/auth/register',
      },
    ]);
    await expect(page.getByLabel('Email')).toHaveCount(0);
  });

  test('reports rate limits, rejected input and network failures when registering', async ({
    page,
  }) => {
    await page.goto('/register');
    await page.getByLabel('Email').fill(USER_EMAIL);
    await password(page).fill(NEW_PASSWORD);

    backend.failures['/auth/register'] = RATE_LIMITED;

    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.locator(ALERT)).toHaveText(RATE_LIMITED_TEXT);

    backend.failures['/auth/register'] = {
      code: 'VALIDATION_FAILED',
      status: 422,
    };

    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'Verifique o endereço de email e a palavra-passe e tente novamente.',
    );

    await page.route('**/api/v1/auth/register', (route) => route.abort());
    await page.getByRole('button', { name: 'Criar conta' }).click();

    await expect(page.locator(ALERT)).toHaveText(NETWORK_TEXT);
    await expect(password(page)).toHaveValue(NEW_PASSWORD);
  });

  test('shows and hides a new password with the keyboard', async ({ page }) => {
    await page.goto('/register');
    await password(page).fill(NEW_PASSWORD);

    await expect(password(page)).toHaveAttribute('type', 'password');

    await page.getByLabel('Mostrar (Palavra-passe)').focus();
    await page.keyboard.press('Space');

    await expect(password(page)).toHaveAttribute('type', 'text');
    await expect(password(page)).toHaveAccessibleDescription(
      'Entre 12 e 128 caracteres.',
    );
  });

  test('confirms an email address from the link and sends the token only there', async ({
    page,
  }) => {
    await page.goto(`/verify-email#token=${GOOD_TOKEN}`);

    await expect(page.locator(STATUS)).toHaveText(
      'O seu endereço de email foi confirmado. Já pode iniciar sessão.',
    );
    expect(backend.requests).toEqual([
      {
        body: { token: GOOD_TOKEN },
        method: 'POST',
        path: '/auth/email-verification/confirm',
      },
    ]);

    await page.getByRole('link', { name: 'Iniciar sessão' }).click();

    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test('reports an invalid or expired verification link and sends a new one', async ({
    page,
  }) => {
    await page.goto('/verify-email#token=used-token');

    await expect(page.locator(ALERT)).toHaveText(INVALID_LINK_TEXT);

    await page.getByLabel('Email').fill(USER_EMAIL);
    await page
      .getByRole('button', { name: 'Enviar nova ligação de confirmação' })
      .click();

    await expect(page.locator(STATUS)).toHaveText(RESENT_TEXT);
    expect(sent(backend, '/auth/email-verification/resend')[0].body).toEqual({
      email: USER_EMAIL,
    });
  });

  test('treats a verification link without a token as invalid', async ({
    page,
  }) => {
    await page.goto('/verify-email');

    await expect(page.locator(ALERT)).toHaveText(INVALID_LINK_TEXT);
    expect(backend.requests).toHaveLength(0);
  });

  test('offers a retry when verification cannot reach the server', async ({
    page,
  }) => {
    backend.failures['/auth/email-verification/confirm'] = RATE_LIMITED;

    await page.goto(`/verify-email#token=${GOOD_TOKEN}`);

    await expect(page.locator(ALERT)).toHaveText(RATE_LIMITED_TEXT);

    delete backend.failures['/auth/email-verification/confirm'];

    await page.getByRole('button', { name: 'Tentar novamente' }).click();

    await expect(page.locator(STATUS)).toHaveText(
      'O seu endereço de email foi confirmado. Já pode iniciar sessão.',
    );
  });

  test('offers to resend the verification email at sign-in', async ({
    page,
  }) => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(USER_EMAIL);
    await password(page).fill(UNVERIFIED_PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.locator(ALERT)).toContainText(
      'Confirme o seu endereço de email',
    );

    await page
      .getByRole('button', { name: 'Enviar nova ligação de confirmação' })
      .click();

    await expect(page.locator(STATUS)).toHaveText(RESENT_TEXT);
    expect(sent(backend, '/auth/email-verification/resend')[0].body).toEqual({
      email: USER_EMAIL,
    });
    await expect(
      page.getByRole('button', { name: 'Enviar nova ligação de confirmação' }),
    ).toHaveCount(0);
  });

  test('does not offer a resend for a wrong password', async ({ page }) => {
    await page.goto('/sign-in');
    await page.getByLabel('Email').fill(USER_EMAIL);
    await password(page).fill('wrong password here');
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'O email ou a palavra-passe estão incorretos.',
    );
    await expect(
      page.getByRole('button', { name: 'Enviar nova ligação de confirmação' }),
    ).toHaveCount(0);
  });

  test('requests a password reset with the same result for any address', async ({
    page,
  }) => {
    await page.goto('/forgot-password');
    await page.getByRole('button', { name: 'Enviar ligação' }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'Indique o seu endereço de email.',
    );

    backend.failures['/auth/password-reset/request'] = RATE_LIMITED;

    await page.getByLabel('Email').fill('nobody@example.test');
    await page.getByRole('button', { name: 'Enviar ligação' }).click();

    await expect(page.locator(ALERT)).toHaveText(RATE_LIMITED_TEXT);

    delete backend.failures['/auth/password-reset/request'];

    await page.getByRole('button', { name: 'Enviar ligação' }).click();

    await expect(page.locator(STATUS)).toHaveText(
      'Se existir uma conta com esse endereço, enviámos uma mensagem com uma ligação válida durante 30 minutos.',
    );
    expect(sent(backend, '/auth/password-reset/request').at(-1)?.body).toEqual({
      email: 'nobody@example.test',
    });
  });

  test('sets a new password from the reset link', async ({ page }) => {
    await page.goto(`/reset-password#token=${GOOD_TOKEN}`);
    await password(page, 'Nova palavra-passe').fill(SHORT_PASSWORD);
    await page.getByRole('button', { name: 'Guardar palavra-passe' }).click();

    await expect(page.locator(ALERT)).toHaveText(PASSWORD_RULE_TEXT);
    expect(backend.requests).toHaveLength(0);

    await password(page, 'Nova palavra-passe').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Guardar palavra-passe' }).click();

    await expect(page.locator(STATUS)).toHaveText(
      'A palavra-passe foi alterada e todas as sessões foram terminadas. Já pode iniciar sessão.',
    );
    expect(backend.requests).toEqual([
      {
        body: { password: NEW_PASSWORD, token: GOOD_TOKEN },
        method: 'POST',
        path: '/auth/password-reset/confirm',
      },
    ]);
  });

  test('reports an invalid, expired or missing reset link', async ({
    page,
  }) => {
    await page.goto('/reset-password#token=expired-token');
    await password(page, 'Nova palavra-passe').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Guardar palavra-passe' }).click();

    await expect(page.locator(ALERT)).toHaveText(INVALID_LINK_TEXT);
    await expect(password(page, 'Nova palavra-passe')).toHaveCount(0);

    await page.getByRole('link', { name: 'Pedir uma nova ligação' }).click();

    await expect(page).toHaveURL(/\/forgot-password$/);

    await page.goto('/reset-password');

    await expect(page.locator(ALERT)).toHaveText(INVALID_LINK_TEXT);
  });

  test('keeps the form after a failure that is not about the link', async ({
    page,
  }) => {
    backend.failures['/auth/password-reset/confirm'] = RATE_LIMITED;

    await page.goto(`/reset-password#token=${GOOD_TOKEN}`);
    await password(page, 'Nova palavra-passe').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Guardar palavra-passe' }).click();

    await expect(page.locator(ALERT)).toHaveText(RATE_LIMITED_TEXT);
    await expect(password(page, 'Nova palavra-passe')).toHaveValue(
      NEW_PASSWORD,
    );
  });
});

test.describe('password change', () => {
  let backend: Backend;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();

    await mockApi(page, backend);
    await page.goto('/settings');
    await page.getByRole('link', { name: 'Segurança' }).click();
    await page.waitForURL(/\/settings\/security$/);
  });

  test('explains that every session ends and rejects bad input', async ({
    page,
  }) => {
    await expect(
      page.getByText(/Alterar a palavra-passe termina todas as sessões/),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Segurança' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page.getByRole('button', { name: 'Alterar palavra-passe' }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'Indique a palavra-passe atual.',
    );

    await password(page, 'Palavra-passe atual').fill('wrong password here');
    await password(page, 'Nova palavra-passe').fill(SHORT_PASSWORD);
    await page.getByRole('button', { name: 'Alterar palavra-passe' }).click();

    await expect(page.locator(ALERT)).toHaveText(PASSWORD_RULE_TEXT);
    expect(sent(backend, '/auth/password-change')).toHaveLength(0);

    await password(page, 'Nova palavra-passe').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Alterar palavra-passe' }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'A palavra-passe atual está incorreta.',
    );
    await expect(page).toHaveURL(/\/settings\/security$/);
  });

  test('changes the password, ends the session and asks to sign in again', async ({
    page,
  }) => {
    backend.preferences.theme = 'dark';

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await password(page, 'Palavra-passe atual').fill(PASSWORD);
    await password(page, 'Nova palavra-passe').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Alterar palavra-passe' }).click();

    await expect(page).toHaveURL(/\/sign-in#password-changed$/);
    await expect(page.locator(STATUS)).toHaveText(
      'A palavra-passe foi alterada e todas as sessões foram terminadas. Inicie sessão com a nova palavra-passe.',
    );
    expect(sent(backend, '/auth/password-change')[0].body).toEqual({
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ledger');
    expect(await page.evaluate(() => Object.keys(window.localStorage))).toEqual(
      [],
    );
  });

  test('reports a failed change and stays signed in', async ({ page }) => {
    backend.failures['/auth/password-change'] = RATE_LIMITED;

    await password(page, 'Palavra-passe atual').fill(PASSWORD);
    await password(page, 'Nova palavra-passe').fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Alterar palavra-passe' }).click();

    await expect(page.locator(ALERT)).toHaveText(RATE_LIMITED_TEXT);
    await expect(page).toHaveURL(/\/settings\/security$/);
  });
});
