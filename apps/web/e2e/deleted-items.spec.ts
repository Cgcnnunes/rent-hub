import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { access, createBackend, memberAccount, mockApi } from './backend';
import type { Backend } from './backend';
import { TODAY } from './contracts-backend';
import { createDeletedItems, deletedItem, mockDeletedItems } from './deleted-items-backend';
import type { DeletedItems } from './deleted-items-backend';
import { ALERT } from './fixtures';
import { fitsAPhone, next, openLink, panel } from './page-helpers';

const LIST_URL = /\/deleted-items\/?$/;
const PAGE = '/deleted-items';
const OTHERS = 'Outros registos apagados';
const EVERYTHING = 'Registos apagados';
const EXPENSE = 'Reparação da caldeira';
const PROPERTY = 'Casa da Serra';
const ROOM = 'Quarto azul';
const RENT = '01/11/2026 · 30/11/2026';

function record(page: Page, name: string): Locator {
  return page.locator('.records__item', { hasText: name });
}

function recover(scope: Locator | Page, name: string): Locator {
  return scope.getByRole('button', { exact: true, name: `Recuperar: ${name}` });
}

test.describe('deleted items', () => {
  let backend: Backend;
  let deleted: DeletedItems;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();
    deleted = createDeletedItems();

    await page.clock.setFixedTime(TODAY);
    await mockApi(page, backend);
    await mockDeletedItems(page, deleted);
  });

  test('puts the record that disappears first at the top', async ({ page }) => {
    await page.goto('/dashboard');
    await openLink(page, 'Itens eliminados', LIST_URL);

    await expect(next(page)).toContainText('Faltam 2 dias para perder este registo');
    await expect(next(page)).toContainText('Em 10/12/2026 desaparece para sempre.');
    await expect(next(page)).toContainText(`Despesa: ${EXPENSE}`);

    await expect(panel(page, OTHERS).locator('.records__title')).toHaveText([ROOM, PROPERTY, RENT]);
    await expect(record(page, RENT)).toContainText('Renda · Eliminação em 06/12/2026');
    await expect(record(page, RENT)).toContainText(
      'Pode recuperar até 05/01/2027 (faltam 28 dias)',
    );
  });

  test('recovers a record, says so, and moves the focus to the result', async ({ page }) => {
    await page.goto(PAGE);
    await recover(next(page), EXPENSE).click();

    const result = page.getByRole('status');

    await expect(result).toContainText(`Recuperado: ${EXPENSE}`);
    await expect(result).toContainText('Os quartos e documentos apagados recuperam-se um a um.');
    await expect(result).toBeFocused();
    await expect(next(page)).toHaveCount(0);
    await expect(panel(page, EVERYTHING).locator('.records__title')).toHaveText([
      ROOM,
      PROPERTY,
      RENT,
    ]);
    expect(deleted.restored).toEqual(['/accounts/own/deleted-items/expense/expense-9/restore']);
  });

  test('asks for the deleted property before its room', async ({ page }) => {
    await page.goto(PAGE);

    await expect(record(page, ROOM)).toContainText(`Recupere primeiro: ${PROPERTY}.`);
    await expect(recover(page, ROOM)).toHaveCount(0);

    await recover(page, PROPERTY).click();
    await expect(record(page, ROOM)).not.toContainText('Recupere primeiro');
    await recover(page, ROOM).click();

    await expect(page.getByRole('status')).toContainText(`Recuperado: ${ROOM}`);
  });

  test('shows a viewer the records without a way to recover them', async ({ page }) => {
    backend.accounts = [memberAccount(access('viewer', { payments: 'editor' }))];

    await page.goto(PAGE);

    await expect(next(page)).toHaveCount(0);
    await expect(record(page, EXPENSE)).toContainText('Atenção: faltam 2 dias');
    await expect(record(page, EXPENSE)).toContainText('Só pode ver este registo.');
    await expect(recover(page, EXPENSE)).toHaveCount(0);
    await expect(recover(page, RENT)).toBeVisible();
  });

  test('loads the list again when a record is no longer there', async ({ page }) => {
    await page.goto(PAGE);
    await expect(next(page)).toContainText(EXPENSE);

    deleted.items = deleted.items.filter((entry) => entry.resourceType !== 'expense');
    await recover(next(page), EXPENSE).click();

    await expect(page.locator(ALERT)).toContainText('já não está nos itens eliminados');
    await expect(next(page)).toHaveCount(0);
    await expect(panel(page, EVERYTHING)).toBeVisible();
  });

  for (const { code, message, status } of [
    { code: 'PARENT_DELETED', message: 'Recupere primeiro o outro.', status: 409 },
    { code: 'FORBIDDEN', message: 'Não tem permissão', status: 403 },
  ]) {
    test(`explains a recovery refused with ${code}`, async ({ page }) => {
      await page.goto(PAGE);

      deleted.failNext = { code, status };
      await recover(next(page), EXPENSE).click();

      await expect(page.locator(ALERT)).toContainText(message);
      await expect(recover(next(page), EXPENSE)).toBeEnabled();
    });
  }

  test('words the last days, an unknown kind, and names written by people', async ({ page }) => {
    deleted.items = [
      deletedItem('expense', 'expenses', '2026-11-02', ['2026-11-08', '2026-12-08']),
      deletedItem('maintenance', 'maintenance', 'Obra de 2026-01-02', ['2026-11-09', '2026-12-09']),
      deletedItem('novelty', 'properties', 'Outra coisa', ['2026-11-15', '2026-12-15']),
    ];

    await page.goto(PAGE);

    await expect(next(page)).toContainText('Este registo desaparece hoje');
    await expect(next(page)).toContainText('Despesa: 02/11/2026');
    await expect(record(page, 'Obra de 2026-01-02')).toContainText('Atenção: falta 1 dia');
    await expect(record(page, 'Outra coisa')).toContainText('Registo · Eliminação em 15/11/2026');
  });

  test('says when there is nothing to recover', async ({ page }) => {
    deleted.items = [];

    await page.goto(PAGE);

    await expect(page.locator('.notice')).toHaveText('Não há nada para recuperar.');
  });

  test('offers to try again when the list does not load', async ({ page }) => {
    await page.route('**/api/v1/**/deleted-items', (route) => route.abort(), { times: 1 });
    await page.goto(PAGE);

    await page.getByRole('button', { name: 'Tentar novamente' }).click();

    await expect(next(page)).toContainText(EXPENSE);
  });

  test('fits a phone', async ({ page }) => {
    expect(await fitsAPhone(page, [PAGE])).toBe(true);
  });
});
