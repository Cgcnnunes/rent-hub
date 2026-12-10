import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { emptyDashboard } from './backend';
import type { Backend } from './backend';
import { fitsAPhone, next, panel } from './page-helpers';
import { mockPropertyRecords } from './property-records';

const BAIXA = { id: 'property-1', name: 'Apartamento da Baixa' };
const LARGO = { id: 'property-3', name: 'Casa do Largo' };
const ROOM = { id: 'room-2', name: 'Quarto verde' };
const DASHBOARD_PATH = '/accounts/own/dashboard';

function forecastEntry(dueDate: string, amount: number, estimated: boolean) {
  return {
    amount,
    contractId: 'contract-1',
    dueDate,
    estimated,
    property: BAIXA,
    room: null,
  };
}

function calendarEvent(
  id: string,
  kind: string,
  date: string,
  rest: Record<string, unknown> = {},
) {
  return {
    amount: null,
    area: 'contracts',
    contractId: 'contract-1',
    currency: 'EUR',
    date,
    daysBefore: null,
    expectedRentId: null,
    id,
    kind,
    maintenanceId: null,
    property: BAIXA,
    rentStatus: null,
    room: null,
    title: null,
    ...rest,
  };
}

function property(
  base: { id: string; name: string },
  rest: Record<string, unknown>,
) {
  return {
    activeContracts: 0,
    renewalsPending: 0,
    roomCount: 0,
    roomsRented: 0,
    wholeRented: false,
    ...base,
    ...rest,
  };
}

function fullDashboard(): Record<string, unknown> {
  return {
    ...emptyDashboard(),
    activity: [
      {
        action: 'created',
        actorUserId: 'user-1',
        area: 'payments',
        id: 'a1',
        occurredAt: '2026-12-08T10:42:00.000Z',
        resourceId: 'receipt-1',
        resourceType: 'rent_receipt',
      },
    ],
    dates: [
      calendarEvent('m-1', 'maintenance_planned', '2026-12-14', {
        area: 'maintenance',
        contractId: null,
        maintenanceId: 'maintenance-2',
        title: 'Pintar a sala',
      }),
      calendarEvent('d-1', 'notice_deadline', '2026-12-20'),
    ],
    forecast: {
      entries: [
        forecastEntry('2026-12-08', 50_000, false),
        forecastEntry('2027-01-08', 30_000, false),
        forecastEntry('2027-01-08', 65_000, true),
        forecastEntry('2027-02-08', 65_000, true),
      ],
      estimatedTotal: 130_000,
      from: '2026-12-08',
      incomplete: true,
      recordedTotal: 80_000,
      to: '2027-03-07',
      total: 210_000,
      unscheduled: [{ contractId: 'contract-4', property: LARGO, room: ROOM }],
    },
    maintenance: [
      {
        id: 'maintenance-2',
        plannedDate: '2026-12-14',
        property: BAIXA,
        reportedDate: '2026-12-01',
        status: 'open',
        title: 'Pintar a sala',
      },
      {
        id: 'maintenance-3',
        plannedDate: null,
        property: { id: 'property-1', name: null },
        reportedDate: '2026-11-20',
        status: 'in_progress',
        title: 'Fuga na cozinha',
      },
    ],
    overdue: [
      {
        contractId: 'contract-1',
        dueDate: '2026-12-01',
        expectedRentId: 'rent-1',
        property: BAIXA,
        remainingAmount: 65_000,
        room: null,
      },
    ],
    overdueTotal: 65_000,
    properties: [
      property(BAIXA, { activeContracts: 1, wholeRented: true }),
      property(LARGO, {
        activeContracts: 2,
        renewalsPending: 1,
        roomCount: 3,
        roomsRented: 2,
      }),
      property({ id: 'property-4', name: 'Casa Nova' }, {}),
    ],
  };
}

function texts(page: Page, title: string, part: string) {
  return panel(page, title).locator(`.records__${part}`);
}

test.describe('dashboard', () => {
  let backend: Backend;

  test.beforeEach(async ({ page }) => {
    ({ backend } = await mockPropertyRecords(page));
    backend.dashboard = fullDashboard();
  });

  test('puts what to do first at the top, in plain sentences', async ({
    page,
  }) => {
    await page.goto('/dashboard');

    await expect(
      page.getByText(
        'Hoje é terça-feira, 8 de dezembro de 2026. Isto é o que precisa de saber.',
      ),
    ).toBeVisible();
    await expect(next(page)).toContainText('O que fazer primeiro');
    await expect(next(page).locator('.records__title')).toHaveText([
      /^A renda de Apartamento da Baixa está em atraso\. Ainda faltam 650,00\s€\.$/,
      'Casa do Largo tem 1 contrato com a renovação por decidir.',
    ]);
    await expect(
      next(page).getByRole('link', {
        name: 'Ver os pagamentos: Apartamento da Baixa',
      }),
    ).toHaveAttribute('href', /\/payments\/view\/?\?id=contract-1$/);
    await expect(
      next(page).getByRole('link', { name: 'Ver os contratos: Casa do Largo' }),
    ).toHaveAttribute('href', /\/contracts\/?$/);
  });

  test('labels the rent of the next 90 days as a prediction', async ({
    page,
  }) => {
    await page.goto('/dashboard');

    const forecast = panel(page, 'Rendas dos próximos 90 dias');

    await expect(forecast).toContainText('É uma previsão.');
    await expect(forecast.locator('.next__headline')).toHaveText(
      /^Até 07\/03\/2027 espera receber cerca de 2\s?100,00\s€: 800,00\s€ já registados e 1\s?300,00\s€ previstos\.$/,
    );
    await expect(forecast.locator('tbody tr')).toHaveText([
      /^Dezembro\s*500,00\s€\s*Já registado$/,
      /^Janeiro\s*950,00\s€\s*Registado e previsto$/,
      /^Fevereiro\s*650,00\s€\s*Previsto$/,
    ]);
    await expect(forecast).toContainText(
      'A previsão pode estar incompleta: há rendas apagadas neste período, que não entram nas contas.',
    );
    await expect(forecast.locator('.records__title')).toHaveText([
      'Não foi possível prever a renda de Casa do Largo · Quarto verde: falta o calendário de rendas.',
    ]);
    await expect(
      forecast.getByRole('link', {
        name: 'Criar o calendário: Casa do Largo · Quarto verde',
      }),
    ).toHaveAttribute('href', /\/payments\/view\/?\?id=contract-4$/);
  });

  test('shows the properties, dates, work, and latest activity', async ({
    page,
  }) => {
    await page.goto('/dashboard');

    await expect(texts(page, 'Os seus imóveis hoje', 'text')).toHaveText([
      'arrendado por inteiro.',
      '2 de 3 quartos arrendados.',
      'livre.',
    ]);
    await expect(
      panel(page, 'Os seus imóveis hoje').getByText('Renovação por decidir'),
    ).toHaveCount(1);
    await expect(texts(page, 'Próximas datas', 'title')).toHaveText([
      '14/12/2026 · Trabalho previsto: Pintar a sala.',
      '20/12/2026 · Termina o prazo que registou para avisar sobre a renovação.',
    ]);
    await expect(texts(page, 'Trabalhos por fazer', 'title')).toHaveText([
      'Pintar a sala · Apartamento da Baixa',
      'Fuga na cozinha · Nome reservado',
    ]);
    await expect(texts(page, 'Trabalhos por fazer', 'text')).toHaveText([
      'Por fazer, planeado para 14/12/2026.',
      'Em curso, sem data marcada.',
    ]);
    await expect(texts(page, 'O que foi feito por último', 'title')).toHaveText(
      ['Você registou um recebimento de renda.'],
    );
    await expect(texts(page, 'O que foi feito por último', 'text')).toHaveText([
      '08/12, 10:42',
    ]);
    expect(
      backend.requests.filter((request) => request.path === DASHBOARD_PATH),
    ).toHaveLength(1);
  });

  test('says when nothing is urgent', async ({ page }) => {
    backend.dashboard = emptyDashboard();

    await page.goto('/dashboard');

    await expect(
      page.getByText(
        'Não há nada urgente: nenhuma renda em atraso e nenhuma renovação por decidir.',
      ),
    ).toBeVisible();
    await expect(panel(page, 'Rendas dos próximos 90 dias')).toContainText(
      'Não há rendas previstas para os próximos 90 dias.',
    );
    await expect(page.getByText('Ainda não tem imóveis.')).toBeVisible();
  });

  test('leaves out the sections a member cannot read', async ({ page }) => {
    backend.dashboard = {
      ...fullDashboard(),
      activity: null,
      dates: null,
      forecast: null,
      overdue: null,
      overdueTotal: null,
      properties: null,
    };

    await page.goto('/dashboard');

    await expect(panel(page, 'Trabalhos por fazer')).toBeVisible();
    await expect(next(page)).toHaveCount(0);
    await expect(panel(page, 'Rendas dos próximos 90 dias')).toHaveCount(0);
    await expect(panel(page, 'Os seus imóveis hoje')).toHaveCount(0);
    await expect(panel(page, 'Próximas datas')).toHaveCount(0);
    await expect(panel(page, 'O que foi feito por último')).toHaveCount(0);
    await expect(page.getByText('Não há nada urgente')).toHaveCount(0);
  });

  test('offers to try again when the dashboard fails to load', async ({
    page,
  }) => {
    backend.failures[DASHBOARD_PATH] = { code: 'INTERNAL_ERROR', status: 500 };

    await page.goto('/dashboard');
    await expect(
      page.getByRole('button', { name: 'Tentar novamente' }),
    ).toBeVisible();

    delete backend.failures[DASHBOARD_PATH];
    await page.getByRole('button', { name: 'Tentar novamente' }).click();

    await expect(next(page)).toContainText('O que fazer primeiro');
  });

  test('fits a phone', async ({ page }) => {
    expect(await fitsAPhone(page, ['/dashboard'])).toBe(true);
  });
});
