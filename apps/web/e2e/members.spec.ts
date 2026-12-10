import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import {
  GOOD_TOKEN,
  MEMBER_EMAIL,
  OTHER_ADDRESS_TOKEN,
  PASSWORD,
  USER_EMAIL,
  USER_ID,
  access,
  createBackend,
  mockApi,
} from './backend';
import type { Backend } from './backend';
import { ALERT } from './fixtures';

const NEW_EMAIL = 'eva@example.test';
const RATE_LIMITED = { code: 'RATE_LIMITED', status: 429 };
const VIEWER_NOTICE =
  'A pessoa convidada fica com acesso de Leitor em todas as áreas que não alterar aqui';

function person(page: Page, email: string): Locator {
  return page.locator('.people__item', { hasText: email });
}

function area(scope: Locator | Page, name: string): Locator {
  return scope.getByRole('group', { name });
}

function sent(backend: Backend, method: string, path: string) {
  return backend.requests.filter(
    (request) => request.method === method && request.path === path,
  );
}

async function openMembers(page: Page): Promise<void> {
  await page.goto('/settings');
  await page.getByRole('link', { name: 'Membros' }).click();
  await page.waitForURL(/\/settings\/members$/);
}

test.describe('members and invitations for the owner', () => {
  let backend: Backend;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();

    await mockApi(page, backend);
    await openMembers(page);
  });

  test('lists members with role and access per area', async ({ page }) => {
    const owner = person(page, USER_EMAIL);
    const member = person(page, MEMBER_EMAIL);

    await expect(owner).toContainText('Proprietário');
    await expect(owner).toContainText('Editor em todas as áreas');
    await expect(owner.getByRole('button')).toHaveCount(0);
    await expect(member).toContainText('Membro');
    await expect(member).toContainText('Editor: 1 · Leitor: 7 · Sem acesso: 1');

    await member.getByText('Acesso por área').click();

    await expect(member.locator('.access-list__row')).toHaveCount(9);
    await expect(
      member.locator('.access-list__row', { hasText: 'Pagamentos' }),
    ).toContainText('Sem acesso');
    await expect(
      member.locator('.access-list__row', { hasText: 'Inquilinos' }),
    ).toContainText('Editor');
  });

  test('changes a member access and can cancel', async ({ page }) => {
    const member = person(page, MEMBER_EMAIL);

    await page
      .getByRole('button', { name: `Alterar acesso: ${MEMBER_EMAIL}` })
      .click();
    await area(member, 'Pagamentos').getByLabel('Editor').check();
    await member.getByRole('button', { name: 'Cancelar' }).click();

    await expect(member).toContainText('Sem acesso: 1');
    expect(sent(backend, 'PATCH', '/accounts/own/members/user-2')).toHaveLength(
      0,
    );

    await page
      .getByRole('button', { name: `Alterar acesso: ${MEMBER_EMAIL}` })
      .click();

    await expect(
      area(member, 'Pagamentos').getByLabel('Sem acesso'),
    ).toBeChecked();

    await area(member, 'Pagamentos').getByLabel('Editor').check();
    await member.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.getByRole('status')).toHaveText('Acesso atualizado.');
    await expect(member).toContainText('Editor: 2 · Leitor: 7');
    expect(
      sent(backend, 'PATCH', '/accounts/own/members/user-2')[0].body,
    ).toEqual({
      access: access('viewer', { payments: 'editor', tenants: 'editor' }),
    });
  });

  test('reports a failed access change and keeps the choice', async ({
    page,
  }) => {
    const member = person(page, MEMBER_EMAIL);

    backend.failures['/accounts/own/members/user-2'] = RATE_LIMITED;

    await page
      .getByRole('button', { name: `Alterar acesso: ${MEMBER_EMAIL}` })
      .click();
    await area(member, 'Documentos').getByLabel('Sem acesso').check();
    await member.getByRole('button', { name: 'Guardar' }).click();

    await expect(member.locator(ALERT)).toHaveText(
      'Demasiados pedidos. Aguarde um pouco e tente novamente.',
    );
    await expect(
      area(member, 'Documentos').getByLabel('Sem acesso'),
    ).toBeChecked();
  });

  test('removes a member only after confirmation', async ({ page }) => {
    const remove = page.getByRole('button', {
      name: `Remover: ${MEMBER_EMAIL}`,
    });
    const dialog = page.getByRole('dialog', { name: 'Remover membro' });

    await remove.focus();
    await page.keyboard.press('Enter');

    await expect(dialog).toContainText(
      `${MEMBER_EMAIL} perde de imediato o acesso a esta conta.`,
    );

    await page.keyboard.press('Escape');

    await expect(dialog).toBeHidden();
    await expect(remove).toBeFocused();

    await remove.click();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    await expect(dialog).toBeHidden();
    expect(
      sent(backend, 'DELETE', '/accounts/own/members/user-2'),
    ).toHaveLength(0);

    await remove.click();
    await dialog.getByRole('button', { name: 'Remover membro' }).click();

    await expect(page.getByRole('status')).toHaveText('Membro removido.');
    await expect(person(page, MEMBER_EMAIL)).toHaveCount(0);
    expect(
      sent(backend, 'DELETE', '/accounts/own/members/user-2'),
    ).toHaveLength(1);
  });

  test('states the Viewer default and shows the access before inviting', async ({
    page,
  }) => {
    const form = page.locator('form', { hasText: 'Convidar uma pessoa' });

    await expect(form.getByText(VIEWER_NOTICE)).toBeVisible();
    await expect(form.getByLabel('Leitor')).toHaveCount(9);

    for (const choice of await form.getByLabel('Leitor').all()) {
      await expect(choice).toBeChecked();
    }

    await expect(form).toContainText(
      'Acesso que vai ser concedido: Leitor em todas as áreas',
    );

    await form.getByRole('button', { name: 'Enviar convite' }).click();

    await expect(form.locator(ALERT)).toHaveText(
      'Indique o seu endereço de email.',
    );

    await form.getByLabel('Email').fill(NEW_EMAIL);
    await area(form, 'Pagamentos').getByLabel('Sem acesso').check();
    await area(form, 'Imóveis').getByLabel('Editor').check();

    await expect(form).toContainText(
      'Acesso que vai ser concedido: Editor: 1 · Leitor: 7 · Sem acesso: 1',
    );

    await form.getByRole('button', { name: 'Enviar convite' }).click();

    await expect(page.getByRole('status')).toHaveText('Convite enviado.');
    expect(sent(backend, 'POST', '/accounts/own/invitations')[0].body).toEqual({
      access: access('viewer', { payments: 'no_access', properties: 'editor' }),
      email: NEW_EMAIL,
    });

    const invitation = person(page, NEW_EMAIL);

    await expect(invitation).toContainText('Expira a 20/12/2026');
    await expect(invitation).toContainText(
      'Editor: 1 · Leitor: 7 · Sem acesso: 1',
    );
    await expect(form.getByLabel('Email')).toHaveValue('');
  });

  test('explains invitation conflicts and limits', async ({ page }) => {
    const form = page.locator('form', { hasText: 'Convidar uma pessoa' });
    const send = form.getByRole('button', { name: 'Enviar convite' });

    await form.getByLabel('Email').fill(MEMBER_EMAIL);
    await send.click();

    await expect(form.locator(ALERT)).toHaveText(
      'Esta pessoa já é membro da conta.',
    );

    await form.getByLabel('Email').fill(USER_EMAIL);
    await send.click();

    await expect(form.locator(ALERT)).toHaveText(
      'Indique um endereço de email válido que não seja o seu.',
    );

    await form.getByLabel('Email').fill(NEW_EMAIL);
    await send.click();
    await expect(page.getByRole('status')).toHaveText('Convite enviado.');
    await form.getByLabel('Email').fill(NEW_EMAIL);
    await send.click();

    await expect(form.locator(ALERT)).toHaveText(
      'Já existe um convite pendente para este endereço. Reenvie-o na lista abaixo.',
    );

    backend.failures['/accounts/own/invitations'] = RATE_LIMITED;

    await form.getByLabel('Email').fill('another@example.test');
    await send.click();

    await expect(form.locator(ALERT)).toHaveText(
      'Demasiados pedidos. Aguarde um pouco e tente novamente.',
    );
    await expect(form.getByLabel('Email')).toHaveValue('another@example.test');
  });

  test('resends an expired invitation and revokes after confirmation', async ({
    page,
  }) => {
    const invitation = person(page, 'old@example.test');
    const dialog = page.getByRole('dialog', { name: 'Revogar convite' });

    await expect(invitation).toContainText('Expirado');

    await page
      .getByRole('button', { name: 'Reenviar: old@example.test' })
      .click();

    await expect(page.getByRole('status')).toHaveText('Convite reenviado.');
    await expect(invitation).toContainText('Expira a 20/12/2026');

    await page
      .getByRole('button', { name: 'Revogar: old@example.test' })
      .click();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    await expect(invitation).toBeVisible();

    await page
      .getByRole('button', { name: 'Revogar: old@example.test' })
      .click();
    await dialog.getByRole('button', { name: 'Revogar convite' }).click();

    await expect(page.getByRole('status')).toHaveText('Convite revogado.');
    await expect(page.getByText('Não há convites pendentes.')).toBeVisible();
    expect(
      sent(backend, 'DELETE', '/accounts/own/invitations/inv-old'),
    ).toHaveLength(1);
  });

  test('chooses a level with the keyboard', async ({ page }) => {
    const member = person(page, MEMBER_EMAIL);

    await page
      .getByRole('button', { name: `Alterar acesso: ${MEMBER_EMAIL}` })
      .click();
    await area(member, 'Imóveis').getByLabel('Leitor').focus();
    await page.keyboard.press('ArrowRight');

    await expect(area(member, 'Imóveis').getByLabel('Editor')).toBeChecked();
    await expect(area(member, 'Imóveis').getByLabel('Editor')).toBeFocused();
  });

  test('fits a phone without scrolling sideways', async ({ page }) => {
    await page.setViewportSize({ height: 800, width: 360 });
    await page
      .getByRole('button', { name: `Alterar acesso: ${MEMBER_EMAIL}` })
      .click();

    await expect(
      area(person(page, MEMBER_EMAIL), 'Notificações').getByLabel('Editor'),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      ),
    ).toBe(false);
  });

  test('offers a retry when the lists cannot be loaded', async ({ page }) => {
    backend.failures['/accounts/own/members'] = RATE_LIMITED;

    await page.reload();

    await expect(page.locator(ALERT)).toHaveText(
      'Demasiados pedidos. Aguarde um pouco e tente novamente.',
    );

    delete backend.failures['/accounts/own/members'];

    await page.getByRole('button', { name: 'Tentar novamente' }).click();

    await expect(person(page, MEMBER_EMAIL)).toBeVisible();
  });
});

test.describe('a member who is not the owner', () => {
  let backend: Backend;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();

    await mockApi(page, backend);
    await page.setViewportSize({ height: 800, width: 1280 });
    await page.goto('/dashboard');
    await page.getByLabel('Conta', { exact: true }).selectOption('shared');
    await page.getByRole('link', { name: 'Definições' }).click();
    await page.getByRole('link', { name: 'Membros' }).click();
  });

  test('is told why members are unavailable and requests nothing', async ({
    page,
  }) => {
    await expect(
      page.getByText(
        'Apenas o proprietário pode gerir os membros e os convites desta conta.',
      ),
    ).toBeVisible();
    await expect(page.locator('.people__item')).toHaveCount(0);
    expect(
      backend.requests.filter(
        (request) =>
          request.path.includes('/shared/') &&
          !request.path.endsWith('/dashboard'),
      ),
    ).toHaveLength(0);
  });

  test('leaves the account after confirmation and loses it at once', async ({
    page,
  }) => {
    const dialog = page.getByRole('dialog', { name: 'Sair da conta' });

    await page.getByRole('button', { name: 'Sair da conta' }).click();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    expect(
      sent(backend, 'DELETE', `/accounts/shared/members/${USER_ID}`),
    ).toHaveLength(0);

    await page.getByRole('button', { name: 'Sair da conta' }).click();
    await dialog.getByRole('button', { name: 'Sair da conta' }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(
      page.getByLabel('Conta', { exact: true }).locator('option'),
    ).toHaveCount(1);
    await expect(page.getByLabel('Conta', { exact: true })).toHaveValue('own');
    expect(
      await page.evaluate(() =>
        window.localStorage.getItem('rent-hub.account'),
      ),
    ).toBe('own');
    expect(
      sent(backend, 'DELETE', `/accounts/shared/members/${USER_ID}`),
    ).toHaveLength(1);
  });

  test('reports a failure to leave inside the confirmation', async ({
    page,
  }) => {
    const dialog = page.getByRole('dialog', { name: 'Sair da conta' });

    backend.failures[`/accounts/shared/members/${USER_ID}`] = RATE_LIMITED;

    await page.getByRole('button', { name: 'Sair da conta' }).click();
    await dialog.getByRole('button', { name: 'Sair da conta' }).click();

    await expect(dialog.locator(ALERT)).toHaveText(
      'Demasiados pedidos. Aguarde um pouco e tente novamente.',
    );
    await expect(page).toHaveURL(/\/settings\/members$/);
  });
});

test.describe('an invited person', () => {
  let backend: Backend;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();

    await mockApi(page, backend);
  });

  test('accepts the invitation and opens the new account', async ({ page }) => {
    await page.goto(`/accept-invitation#token=${GOOD_TOKEN}`);

    await expect(page.locator('.notice[role=status]')).toHaveText(
      'Convite aceite. Já tem acesso à conta.',
    );
    expect(sent(backend, 'POST', '/invitations/accept')).toEqual([
      {
        body: { token: GOOD_TOKEN },
        method: 'POST',
        path: '/invitations/accept',
      },
    ]);

    await page.getByRole('link', { name: 'Abrir a conta' }).click();

    await expect(page.getByLabel('Conta', { exact: true })).toHaveValue(
      'invited',
    );
    await expect(
      page.getByLabel('Conta', { exact: true }).locator('option'),
    ).toHaveCount(3);
  });

  test('is asked to sign in first and returns to the invitation', async ({
    page,
  }) => {
    backend.signedIn = false;

    await page.goto(`/accept-invitation#token=${GOOD_TOKEN}`);

    await expect(
      page.getByText(/Para aceitar o convite, inicie sessão/),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Criar conta' })).toBeVisible();

    await page.getByRole('link', { name: 'Iniciar sessão' }).click();
    await page.getByLabel('Email').fill(USER_EMAIL);
    await page.getByLabel('Palavra-passe', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page.locator('.notice[role=status]')).toHaveText(
      'Convite aceite. Já tem acesso à conta.',
    );
    expect(
      await page.evaluate(() => Object.keys(window.sessionStorage)),
    ).toEqual([]);
  });

  test('is told about an address mismatch without seeing the invited address', async ({
    page,
  }) => {
    await page.goto(`/accept-invitation#token=${OTHER_ADDRESS_TOKEN}`);

    await expect(page.locator(ALERT)).toHaveText(
      'Este convite foi enviado para outro endereço de email. Inicie sessão com o endereço que recebeu o convite.',
    );
    await expect(page.locator('body')).not.toContainText('@');

    await page
      .getByRole('button', { name: 'Terminar sessão e mudar de utilizador' })
      .click();

    await expect(page).toHaveURL(/\/sign-in$/);
    expect(sent(backend, 'POST', '/auth/logout')).toHaveLength(1);
    expect(await page.evaluate(() => Object.keys(window.localStorage))).toEqual(
      [],
    );
  });

  test('is told when the invitation is invalid, revoked, expired or missing', async ({
    page,
  }) => {
    await page.goto('/accept-invitation#token=revoked-invitation-token');

    await expect(page.locator(ALERT)).toContainText(
      'Este convite é inválido, já foi usado, foi revogado ou expirou.',
    );

    await page.goto('/accept-invitation');

    await expect(page.locator(ALERT)).toContainText('Este convite é inválido');
  });

  test('can retry after a failure that is not about the invitation', async ({
    page,
  }) => {
    backend.failures['/invitations/accept'] = RATE_LIMITED;

    await page.goto(`/accept-invitation#token=${GOOD_TOKEN}`);

    await expect(page.locator(ALERT)).toHaveText(
      'Demasiados pedidos. Aguarde um pouco e tente novamente.',
    );

    delete backend.failures['/invitations/accept'];

    await page.getByRole('button', { name: 'Tentar novamente' }).click();

    await expect(page.locator('.notice[role=status]')).toHaveText(
      'Convite aceite. Já tem acesso à conta.',
    );
  });
});
