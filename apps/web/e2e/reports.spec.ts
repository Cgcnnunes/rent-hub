import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { access, memberAccount } from './backend';
import type { Backend } from './backend';
import { fitsAPhone, next, panel } from './page-helpers';
import { mockPropertyRecords } from './property-records';
import { OLDER_CURSOR, createReports, mockReports } from './reports-backend';
import type { Reports } from './reports-backend';

const REPORTS_URL = /\/reports\/?$/;
const ACTIVITY_URL = /\/activity\/?$/;
const PLACE = 'Apartamento da Baixa';
const RENT_LINK = /\/payments\/view\/?\?id=contract-1$/;

function navigation(page: Page) {
  return page.getByRole('navigation', { name: 'Navegação principal' });
}

function reportQueries(reports: Reports, report: string): string[] {
  return reports.requests
    .filter((request) => request.path.endsWith(`/reports/${report}`))
    .map((request) => request.query);
}

test.describe('reports and activity', () => {
  let backend: Backend;
  let reports: Reports;

  test.beforeEach(async ({ page }) => {
    ({ backend } = await mockPropertyRecords(page));
    reports = createReports();

    await mockReports(page, reports);
  });

  test('shows the year step by step, what needs attention first', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await navigation(page).getByRole('link', { name: 'Relatórios' }).click();
    await page.waitForURL(REPORTS_URL);

    const years = page.getByRole('group', { name: 'De que ano quer ver?' });

    await expect(years.getByRole('button')).toHaveText([
      '2026',
      '2025',
      '2024',
    ]);
    await expect(years.getByRole('button', { name: '2026' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await expect(next(page)).toContainText('Precisa de atenção');
    await expect(next(page)).toContainText(
      /Hoje há 650,00\s€ de renda em atraso\./,
    );
    await expect(next(page).locator('.records__text')).toHaveText([
      /^Apartamento da Baixa: 650,00\s€, devia ter sido paga a 01\/12\/2026\.$/,
      'Falta registar a renda de Apartamento da Baixa · Quarto verde, de 01/03/2026 a 31/03/2026. Os valores abaixo não a incluem.',
    ]);
    await expect(
      next(page).getByRole('link', {
        exact: true,
        name: `Ver os pagamentos: ${PLACE}`,
      }),
    ).toHaveAttribute('href', RENT_LINK);

    const rent = panel(page, 'Rendas de 2026');

    await expect(rent).toContainText(
      /Havia 5\s?950,00\s€ a receber, depois de 50,00\s€ de descontos combinados\. Recebeu 5\s?450,00\s€\./,
    );
    await expect(rent.locator('tbody tr')).toHaveCount(12);
    await expect(rent.locator('tbody tr').nth(1)).toHaveText(
      /^Fevereiro\s*450,00\s€\s*450,00\s€$/,
    );
    await expect(rent.locator('tfoot tr')).toHaveText(
      /^Total\s*5\s?950,00\s€\s*5\s?450,00\s€$/,
    );

    const expenses = panel(page, 'Despesas de 2026');

    await expect(expenses).toContainText(
      /Gastou 2\s?900,00\s€\. O tipo com mais gastos foi Manutenção e reparações\./,
    );
    await expect(expenses.locator('tbody th')).toHaveText([
      'Manutenção e reparações',
      'Condomínio',
      'Impostos e taxas',
    ]);

    await expect(panel(page, 'Imóveis').locator('.records__text')).toHaveText([
      '3 quartos, 2 contratos em vigor. 1 contrato começa em 2026.',
      '0 contratos em vigor. 1 contrato acaba em 2026. Arquivado.',
    ]);

    expect(reportQueries(reports, 'payments')).toEqual(['?year=2026']);
    expect(reportQueries(reports, 'expenses')).toEqual(['?year=2026']);
    expect(reportQueries(reports, 'portfolio')).toEqual(['?year=2026']);
  });

  test('changes the year with one button', async ({ page }) => {
    await page.goto('/reports');
    await expect(panel(page, 'Rendas de 2026')).toBeVisible();

    await page.getByRole('button', { name: '2025' }).click();

    await expect(panel(page, 'Rendas de 2025')).toContainText(
      /Havia 5\s?950,00\s€ a receber, depois de 50,00\s€ de descontos combinados\. Recebeu 5\s?950,00\s€\./,
    );
    await expect(panel(page, 'Despesas de 2025')).toContainText(
      'Não registou despesas neste ano.',
    );
    await expect(page.getByRole('button', { name: '2025' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(reportQueries(reports, 'payments').at(-1)).toBe('?year=2025');
  });

  test('says when everything is up to date', async ({ page }) => {
    reports.overdue = [];
    reports.gaps = [];

    await page.goto('/reports');

    await expect(page.getByRole('status').getByText('Está tudo')).toHaveText(
      'Está tudo em dia: não há renda em atraso nem renda por registar.',
    );
    await expect(next(page)).toHaveCount(0);
  });

  test('offers to try again when a report fails to load', async ({ page }) => {
    reports.failNext = 500;

    await page.goto('/reports');
    await page.getByRole('button', { name: 'Tentar novamente' }).click();

    await expect(panel(page, 'Rendas de 2026')).toBeVisible();
    await expect(panel(page, 'Despesas de 2026')).toBeVisible();
    await expect(panel(page, 'Imóveis')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Tentar novamente' }),
    ).toHaveCount(0);
  });

  test('shows only the reports the member may read', async ({ page }) => {
    backend.accounts = [
      memberAccount(access('no_access', { payments: 'viewer' })),
    ];

    await page.goto('/reports');

    await expect(panel(page, 'Rendas de 2026')).toBeVisible();
    await expect(panel(page, 'Despesas de 2026')).toHaveCount(0);
    await expect(panel(page, 'Imóveis')).toHaveCount(0);
    expect(reportQueries(reports, 'expenses')).toEqual([]);
    expect(reportQueries(reports, 'portfolio')).toEqual([]);
  });

  test('hides the links from a member who cannot read the areas', async ({
    page,
  }) => {
    backend.accounts = [
      memberAccount(access('no_access', { contracts: 'viewer' })),
    ];

    await page.goto('/dashboard');

    await expect(
      navigation(page).getByRole('link', { name: 'Contratos' }),
    ).toBeVisible();
    await expect(
      navigation(page).getByRole('link', { name: 'Relatórios' }),
    ).toHaveCount(0);
    await expect(
      navigation(page).getByRole('link', { name: 'Atividade' }),
    ).toHaveCount(0);
  });

  test('tells the activity in sentences, day by day', async ({ page }) => {
    await page.goto('/dashboard');
    await navigation(page).getByRole('link', { name: 'Atividade' }).click();
    await page.waitForURL(ACTIVITY_URL);

    await expect(panel(page, 'Hoje').locator('.records__title')).toHaveText([
      '10:42 Você registou um recebimento de renda.',
      '09:15 Outro membro alterou um contrato.',
    ]);
    await expect(panel(page, 'Hoje').locator('.records__text')).toHaveText([
      'Pagamentos',
      'Contratos',
    ]);
    await expect(panel(page, 'Ontem').locator('.records__title')).toHaveText([
      '18:03 Você registou uma despesa.',
      '08:47 A limpeza automática apagou de vez um imóvel.',
    ]);

    await page.getByRole('button', { name: 'Mostrar mais antigos' }).click();

    await expect(
      panel(page, '20/11/2026').locator('.records__title'),
    ).toHaveText([
      '15:30 Você marcou um contrato como assinado.',
      '09:00 Você alterou o nome da conta.',
    ]);
    await expect(
      panel(page, '20/11/2026').locator('.records__text'),
    ).toHaveText(['Contratos', 'Conta']);
    await expect(
      panel(page, '19/11/2026').locator('.records__title'),
    ).toHaveText(['09:00 Outro membro fez uma alteração.']);
    await expect(
      page.getByRole('button', { name: 'Mostrar mais antigos' }),
    ).toHaveCount(0);
    expect(reports.requests.at(-1)?.query).toBe(`?cursor=${OLDER_CURSOR}`);
  });

  test('says when there is no activity yet', async ({ page }) => {
    reports.activity = [];

    await page.goto('/activity');

    await expect(
      page.getByText('Ainda não há nada registado na atividade.'),
    ).toBeVisible();
  });

  test('fits a phone', async ({ page }) => {
    expect(await fitsAPhone(page, ['/reports', '/activity'])).toBe(true);
  });
});
