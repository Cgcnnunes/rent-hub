import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

import { createBackend, mockApi } from './backend';
import type { Backend } from './backend';
import { TODAY, createContracts, mockContracts } from './contracts-backend';
import { createDocuments, mockDocuments } from './documents-backend';
import type { Documents } from './documents-backend';
import { createExpenses, mockExpenses } from './expenses-backend';
import type { Expenses } from './expenses-backend';
import { next } from './page-helpers';
import { createPortfolio, mockPortfolio } from './portfolio-backend';

export interface PropertyRecords {
  backend: Backend;
  documents: Documents;
  expenses: Expenses;
}

/** Answers for the areas whose records belong to a property, on a fixed day. */
export async function mockPropertyRecords(
  page: Page,
): Promise<PropertyRecords> {
  const portfolio = createPortfolio();

  const records: PropertyRecords = {
    backend: createBackend(),
    documents: createDocuments(),
    expenses: createExpenses(),
  };

  await page.clock.setFixedTime(TODAY);
  await mockApi(page, records.backend);
  await mockPortfolio(page, portfolio);
  await mockContracts(page, createContracts(), portfolio);
  await mockDocuments(page, records.documents);
  await mockExpenses(page, records.expenses);

  return records;
}

export interface NewRecordForm {
  list: string;
  newUrl: RegExp;
  propertyQuestion: string;
  record: string;
}

/** Opens the form from the next step of the list and expects it to ask for the property first. */
export async function openNewRecord(
  page: Page,
  form: NewRecordForm,
): Promise<void> {
  await page.goto(form.list);
  await next(page).getByRole('link', { name: form.record }).click();
  await page.waitForURL(form.newUrl);

  await expect(page.locator('.steps')).toHaveText('Passo 1 de 3');
  await expect(
    page.getByRole('heading', { name: form.propertyQuestion }),
  ).toBeFocused();
  // An archived property accepts no new record, so it is not offered.
  await expect(page.getByLabel('Imóvel').locator('option')).toHaveText([
    'Apartamento da Baixa',
  ]);
}

/** Opens the page and expects the notice that explains why it shows nothing. */
export async function expectNotice(
  page: Page,
  path: string,
  notice: string,
): Promise<void> {
  await page.goto(path);

  await expect(page.locator('.notice')).toHaveText(notice);
}
