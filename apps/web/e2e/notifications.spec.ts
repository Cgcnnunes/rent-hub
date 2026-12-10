import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { access, memberAccount } from './backend';
import type { Backend } from './backend';
import { ALERT } from './fixtures';
import {
  LATER_ID,
  OVERDUE_ID,
  createAlerts,
  mockAlerts,
} from './notifications-backend';
import type { Alerts } from './notifications-backend';
import { fitsAPhone, next, panel, saveSettings } from './page-helpers';
import { mockPropertyRecords } from './property-records';

const LIST_URL = /\/notifications\/?$/;
const CALENDAR_URL = /\/calendar\/?$/;
const OVERDUE = 'A renda de Apartamento da Baixa está em atraso.';
const SOON =
  'Faltam 6 dias para o prazo de renovação do contrato de Apartamento da Baixa · Quarto verde.';
const LATER =
  'Faltam 28 dias para o prazo de renovação do contrato de Nome reservado.';
const SEEN = LATER;
const MARK_READ = 'Já tratei, marcar como visto';

function navigation(page: Page) {
  return page.getByRole('navigation', { name: 'Navegação principal' });
}

function patches(alerts: Alerts) {
  return alerts.requests.filter((request) => request.method === 'PATCH');
}

test.describe('notifications and calendar', () => {
  let alerts: Alerts;
  let backend: Backend;

  test.beforeEach(async ({ page }) => {
    ({ backend } = await mockPropertyRecords(page));
    alerts = createAlerts();

    await mockAlerts(page, alerts);
  });

  test('puts the most urgent alert first, in plain sentences', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await navigation(page).getByRole('link', { name: 'Notificações' }).click();
    await page.waitForURL(LIST_URL);

    await expect(page.getByText('Tem 3 avisos por ver.')).toBeVisible();
    await expect(next(page)).toContainText('O que fazer a seguir');
    await expect(next(page)).toContainText(OVERDUE);
    await expect(next(page)).toContainText(
      /Devia ter sido paga a 01\/12\/2026\. Ainda faltam 650,00\s€\./,
    );
    await expect(
      next(page).getByRole('link', { name: 'Ver os pagamentos' }),
    ).toHaveAttribute('href', /\/payments\/view\/?\?id=contract-1$/);

    await expect(panel(page, 'Por ver').locator('.records__title')).toHaveText([
      SOON,
      LATER,
    ]);
    await expect(panel(page, 'Por ver')).toContainText(
      'O prazo que registou para avisar é 14/12/2026.',
    );
    await expect(
      panel(page, 'Por ver').getByRole('link', {
        name: `Abrir o contrato: ${SOON}`,
      }),
    ).toHaveAttribute('href', /\/contracts\/view\/?\?id=contract-1$/);

    await expect(
      panel(page, 'Já vistos').locator('.records__title'),
    ).toHaveText([SEEN]);
  });

  test('marks alerts as seen and as unseen again', async ({ page }) => {
    await page.goto('/notifications');

    await next(page).getByRole('button', { name: MARK_READ }).click();

    await expect(page.locator('.form__status')).toHaveText(
      'O aviso foi marcado como visto.',
    );
    expect(patches(alerts).at(-1)).toMatchObject({
      body: { read: true },
      path: `/accounts/own/notifications/${OVERDUE_ID}`,
    });
    await expect(page.getByText('Tem 2 avisos por ver.')).toBeVisible();
    await expect(next(page)).toContainText(SOON);
    await expect(
      panel(page, 'Já vistos').locator('.records__title'),
    ).toHaveText([OVERDUE, SEEN]);

    await panel(page, 'Já vistos')
      .getByRole('button', { name: `Marcar como não visto: ${OVERDUE}` })
      .click();

    await expect(page.locator('.form__status')).toHaveText(
      'O aviso voltou a ficar por ver.',
    );
    expect(patches(alerts).at(-1)).toMatchObject({
      body: { read: false },
      path: `/accounts/own/notifications/${OVERDUE_ID}`,
    });
    await expect(next(page)).toContainText(OVERDUE);

    await panel(page, 'Por ver')
      .getByRole('button', { name: `Marcar como visto: ${LATER}` })
      .click();

    await expect(page.getByText('Tem 2 avisos por ver.')).toBeVisible();
    expect(patches(alerts).at(-1)?.path).toContain(LATER_ID);
  });

  test('reloads the list when an alert no longer applies', async ({ page }) => {
    await page.goto('/notifications');
    await expect(next(page)).toContainText(OVERDUE);

    alerts.failNext = { code: 'NOT_FOUND', status: 404 };
    alerts.notifications = alerts.notifications.filter(
      (entry) => entry.id !== OVERDUE_ID,
    );

    await next(page).getByRole('button', { name: MARK_READ }).click();

    await expect(page.locator(ALERT)).toHaveText(
      'Este aviso já não se aplica. A lista foi atualizada.',
    );
    await expect(next(page)).toContainText(SOON);
  });

  test('says when nothing needs attention', async ({ page }) => {
    alerts.notifications = [];

    await page.goto('/notifications');

    await expect(page.getByRole('status').getByText('Não há nada')).toHaveText(
      'Não há nada a precisar da sua atenção.',
    );
    await expect(next(page)).toHaveCount(0);
  });

  test('shows the dates of each month, day by day', async ({ page }) => {
    await page.goto('/dashboard');
    await navigation(page).getByRole('link', { name: 'Calendário' }).click();
    await page.waitForURL(CALENDAR_URL);

    await expect(
      page.getByRole('heading', { name: 'dezembro de 2026' }),
    ).toBeVisible();

    const days = page.locator('.calendar-day__title');

    await expect(days).toHaveText(['01/12/2026', '07/12/2026', '14/12/2026']);
    expect(alerts.requests.at(-1)?.query).toBe(
      '?from=2026-12-01&to=2026-12-31',
    );

    const deadlineDay = page.locator('.panel', {
      has: page.getByRole('heading', { name: '14/12/2026' }),
    });

    await expect(deadlineDay.locator('.records__title')).toHaveText([
      'Termina o prazo que registou para avisar sobre a renovação.',
      'Trabalho previsto: Pintar a sala.',
    ]);
    const openLinks = deadlineDay.getByRole('link', {
      name: 'Abrir: Apartamento da Baixa',
    });

    await expect(openLinks.first()).toHaveAttribute(
      'href',
      /\/contracts\/view\/?\?id=contract-1$/,
    );
    await expect(openLinks.nth(1)).toHaveAttribute(
      'href',
      /\/maintenance\/view\/?\?id=maintenance-2$/,
    );
    await expect(page.locator('.records__title').first()).toHaveText(
      /Vence a renda\. Faltam 650,00\s€\./,
    );
    await expect(page.locator('.records__title').nth(1)).toHaveText(
      'Lembrete: faltam 7 dias do prazo para avisar sobre a renovação.',
    );

    await page.getByRole('button', { name: 'Mês seguinte' }).click();

    await expect(
      page.getByRole('heading', { name: 'janeiro de 2027' }),
    ).toBeVisible();
    await expect(days).toHaveText(['01/01/2027', '31/01/2027']);
    await expect(page.locator('.records__title')).toHaveText([
      'Vence a renda. Já está paga.',
      'Acaba o contrato.',
    ]);
    await expect(page.locator('.records__text').nth(1)).toHaveText(
      'Apartamento da Baixa · Quarto verde',
    );

    await page.getByRole('button', { name: 'Mês anterior' }).click();
    await page.getByRole('button', { name: 'Mês anterior' }).click();

    await expect(
      page.getByRole('heading', { name: 'novembro de 2026' }),
    ).toBeVisible();
    await expect(
      page.getByText('Não há datas marcadas neste mês.'),
    ).toBeVisible();
  });

  test('marks today in the calendar', async ({ page }) => {
    alerts.events.push({
      ...alerts.events[0],
      date: '2026-12-08',
      id: 'today',
    });

    await page.goto('/calendar');

    await expect(
      page.getByRole('heading', { name: '08/12/2026 · Hoje' }),
    ).toBeVisible();
  });

  test('saves the choice of alerts in the preferences', async ({ page }) => {
    await page.goto('/settings');

    await page
      .getByLabel('Avisar-me dos prazos de renovação dos contratos')
      .uncheck();
    await saveSettings(page);
    expect(backend.requests.at(-1)?.body).toMatchObject({
      notifyOverdueRent: true,
      notifyRenewalReminders: false,
    });
  });

  test('hides the links from a member who cannot read the areas', async ({
    page,
  }) => {
    backend.accounts = [
      memberAccount(
        access('no_access', {
          notifications: 'no_access',
          properties: 'viewer',
        }),
      ),
    ];

    await page.goto('/dashboard');

    await expect(
      navigation(page).getByRole('link', { name: 'Imóveis' }),
    ).toBeVisible();
    await expect(
      navigation(page).getByRole('link', { name: 'Notificações' }),
    ).toHaveCount(0);
    await expect(
      navigation(page).getByRole('link', { name: 'Calendário' }),
    ).toHaveCount(0);
  });

  test('fits a phone', async ({ page }) => {
    expect(await fitsAPhone(page, ['/notifications', '/calendar'])).toBe(true);
  });
});
