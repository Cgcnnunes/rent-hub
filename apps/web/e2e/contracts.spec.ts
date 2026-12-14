import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { access, createBackend, memberAccount, mockApi } from './backend';
import type { Backend } from './backend';
import {
  DRAFT_CONTRACT_ID,
  ROOM_ID,
  SIGNED_CONTRACT_ID,
  TODAY,
  createContracts,
  mockContracts,
} from './contracts-backend';
import type { Contracts } from './contracts-backend';
import {
  OTHER_TENANT_ID,
  PROPERTY_ID,
  PROPERTY_NAME,
  SPACE_NAME,
  createPortfolio,
  mockPortfolio,
} from './portfolio-backend';
import type { Portfolio } from './portfolio-backend';
import { createDocuments, mockDocuments } from './documents-backend';
import { ALERT } from './fixtures';
import { PHONE, fitsTheScreen, next, openLink, panel, proceed, saveLetter } from './page-helpers';

const CONTRACTS_URL = /\/contracts\/?$/;
const VIEW_URL = /\/contracts\/view\/?\?id=/;
const SIGNED_PATH = `/accounts/own/contracts/${SIGNED_CONTRACT_ID}`;
const DRAFT_PATH = `/accounts/own/contracts/${DRAFT_CONTRACT_ID}`;

function sent(contracts: Contracts, method: string, path: string) {
  return contracts.requests.filter((request) => request.method === method && request.path === path);
}

async function openContract(page: Page, id: string): Promise<void> {
  await page.goto(`/contracts/view?id=${id}`);
  await expect(next(page)).toBeVisible();
}

test.describe('contracts', () => {
  let backend: Backend;
  let portfolio: Portfolio;
  let contracts: Contracts;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();
    portfolio = createPortfolio();
    contracts = createContracts();

    await page.clock.setFixedTime(TODAY);
    await mockApi(page, backend);
    await mockPortfolio(page, portfolio);
    await mockContracts(page, contracts, portfolio);
  });

  test('reaches the list from the navigation and opens a contract', async ({ page }) => {
    await page.goto('/dashboard');
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('link', { name: 'Contratos' })
      .click();
    await page.waitForURL(CONTRACTS_URL);

    const signed = page.getByRole('row', { name: SPACE_NAME });

    await expect(signed).toContainText('Maria Santos');
    await expect(signed).toContainText('01/01/2026 a 31/12/2026');
    await expect(signed).toContainText('Assinado');
    await expect(signed).toContainText('Renovação por decidir');
    await expect(page.getByRole('row', { name: 'Bruno Costa' })).toContainText('Rascunho');
    await expect(page.getByText('Terminado', { exact: true })).toHaveCount(0);

    await openLink(page, SPACE_NAME, VIEW_URL);

    const details = panel(page, 'Dados do contrato');

    await expect(details).toContainText('450,00');
    await expect(details).toContainText('por mês');
    await expect(details).toContainText('900,00');
    await expect(details).toContainText('A cada 12 meses');
  });

  test('shows ended contracts in their own list', async ({ page }) => {
    await page.goto('/contracts');
    await page.getByRole('link', { name: 'Terminados' }).click();
    await page.waitForURL(/\/contracts\/past\/?$/);

    await expect(page.getByRole('row', { name: PROPERTY_NAME })).toContainText(
      '01/01/2024 a 31/12/2024',
    );
    await expect(page.getByText('Rascunho')).toHaveCount(0);
  });

  test('keeps the list and the questions readable on a phone', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/contracts');

    await expect(page.getByRole('link', { name: SPACE_NAME })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Estado' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Inquilinos' })).toBeHidden();
    expect(await fitsTheScreen(page)).toBe(true);

    await page.goto('/contracts/new');

    await expect(page.getByText('Passo 1 de 6')).toBeVisible();
    expect(await fitsTheScreen(page)).toBe(true);

    await openContract(page, SIGNED_CONTRACT_ID);

    expect(await fitsTheScreen(page)).toBe(true);
  });

  test('creates a draft one question at a time', async ({ page }) => {
    await page.goto('/contracts');
    await page.getByRole('link', { name: 'Novo contrato' }).click();

    await expect(page.getByText('Passo 1 de 6')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Que espaço vai arrendar?' })).toBeVisible();

    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.locator(ALERT)).toContainText('Verifique os campos');
    await expect(page.getByText('Passo 1 de 6')).toBeVisible();

    await page.getByLabel('Imóvel', { exact: true }).selectOption(PROPERTY_ID);
    await page.getByLabel('Apenas um quarto').check();

    await expect(page.getByLabel('Quarto', { exact: true })).toHaveValue(ROOM_ID);

    await proceed(page, 'De quando a quando?');
    await page.getByLabel('Data de início').fill('2028-03-01');
    await page.getByLabel('Data de fim').fill('2028-02-01');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.getByText('A data de fim tem de ser igual ou posterior')).toBeVisible();

    await page.getByLabel('Data de fim').fill('2029-02-28');
    await proceed(page, 'Quem assina o contrato?');
    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.getByText('Escolha pelo menos um inquilino.')).toBeVisible();

    await page.getByLabel('Bruno Costa').check();
    await proceed(page, 'Quanto é a renda?');
    await page.getByLabel('Renda', { exact: true }).fill('450,5');
    await page.getByLabel('Caução').fill('900');
    await proceed(page, 'Quem mais vai viver no espaço?');
    await page.getByLabel('Crianças').fill('2');
    await page.getByLabel('Não', { exact: true }).check();
    await proceed(page, 'O contrato renova-se?');
    await page.getByLabel('Sim, renova-se').check();
    await page.getByLabel('Duração de cada renovação').fill('12');
    await page.getByLabel('Prazo de aviso').fill('2028-11-30');
    await page.getByRole('button', { name: 'Guardar rascunho' }).click();
    await page.waitForURL(VIEW_URL);

    expect(sent(contracts, 'POST', '/accounts/own/contracts')[0]?.body).toEqual({
      children: 2,
      depositAmount: 90000,
      endDate: '2029-02-28',
      noticeDeadline: '2028-11-30',
      noticeReminderDays: [60, 30, 7],
      otherAdults: null,
      pets: 'no',
      propertyId: PROPERTY_ID,
      renewalMonths: 12,
      rentAmount: 45050,
      rentFrequency: 'monthly',
      roomId: ROOM_ID,
      startDate: '2028-03-01',
      tenantIds: [OTHER_TENANT_ID],
    });
    await expect(
      next(page).getByRole('heading', { name: 'A seguir: rever e assinar' }),
    ).toBeVisible();
    await expect(panel(page, 'Dados do contrato')).toContainText('Rascunho');
  });

  test('warns about occupied dates and goes back without losing answers', async ({ page }) => {
    await page.goto('/contracts/new');
    await page.getByLabel('Imóvel', { exact: true }).selectOption(PROPERTY_ID);
    await proceed(page, 'De quando a quando?');
    await page.getByLabel('Data de início').fill('2027-06-01');
    await page.getByLabel('Data de fim').fill('2027-08-31');

    const warning = page.locator('.notice', {
      hasText: 'já tem um contrato assinado',
    });

    await expect(warning).toContainText('01/01/2026 a 31/12/2027');
    await expect(warning).toContainText('Pode guardar o rascunho');

    await page.getByLabel('Data de início').fill('2028-06-01');
    await page.getByLabel('Data de fim').fill('2028-08-31');

    await expect(warning).toHaveCount(0);

    await page.getByRole('button', { name: 'Voltar atrás' }).click();

    await expect(page.getByLabel('Imóvel', { exact: true })).toHaveValue(PROPERTY_ID);

    await page.getByRole('button', { name: 'Continuar' }).click();

    await expect(page.getByLabel('Data de início')).toHaveValue('2028-06-01');
  });

  test('adds a new tenant while choosing who signs', async ({ page }) => {
    await page.goto('/contracts/new');
    await page.getByLabel('Imóvel', { exact: true }).selectOption(PROPERTY_ID);
    await proceed(page, 'De quando a quando?');
    await page.getByLabel('Data de início').fill('2028-06-01');
    await page.getByLabel('Data de fim').fill('2028-08-31');
    await proceed(page, 'Quem assina o contrato?');
    await page.getByRole('button', { name: 'Adicionar um inquilino novo' }).click();
    await page.getByLabel('Nome').fill('Carla Dias');
    await page.getByRole('button', { name: 'Adicionar inquilino' }).click();

    await expect(page.getByLabel('Carla Dias')).toBeChecked();
    expect(portfolio.tenants.some((tenant) => tenant.fields.name === 'Carla Dias')).toBe(true);
  });

  test('signs a draft, cancels it before it starts and deletes it', async ({ page }) => {
    contracts.signConflicts = [{ endDate: '2027-12-31', startDate: '2027-01-01' }];

    await openContract(page, DRAFT_CONTRACT_ID);
    await page.getByRole('button', { name: 'Assinar contrato' }).click();

    await expect(page.locator(ALERT)).toContainText('Datas ocupadas: 01/01/2027 a 31/12/2027.');

    contracts.signConflicts = [];

    await page.getByRole('button', { name: 'Assinar contrato' }).click();

    await expect(page.getByRole('status').first()).toContainText('Contrato assinado.');
    await expect(next(page)).toContainText('O contrato começa a 01/02/2027.');
    await expect(page.getByRole('button', { name: 'Assinar contrato' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Cancelar contrato' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancelar contrato' }).click();

    await expect(next(page).getByRole('heading', { name: 'Contrato cancelado' })).toBeVisible();
    expect(sent(contracts, 'POST', `${DRAFT_PATH}/cancel`)).toHaveLength(1);

    await page.getByRole('button', { name: 'Apagar contrato' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Apagar contrato' }).click();
    await page.waitForURL(CONTRACTS_URL);

    await expect(page.getByRole('link', { name: SPACE_NAME })).toBeVisible();
    await expect(page.getByText('Bruno Costa')).toHaveCount(0);
  });

  test('changes a draft through the same questions', async ({ page }) => {
    await openContract(page, DRAFT_CONTRACT_ID);
    await page.getByRole('link', { name: 'Alterar dados' }).click();

    await expect(page.getByLabel('Imóvel', { exact: true })).toHaveValue(PROPERTY_ID);

    await proceed(page, 'De quando a quando?');

    await expect(page.getByLabel('Data de início')).toHaveValue('2027-02-01');

    await page.getByLabel('Data de início').fill('2028-02-01');
    await page.getByLabel('Data de fim').fill('2029-01-31');
    await proceed(page, 'Quem assina o contrato?');

    await expect(page.getByLabel('Bruno Costa')).toBeChecked();

    await proceed(page, 'Quanto é a renda?');
    await proceed(page, 'Quem mais vai viver no espaço?');
    await proceed(page, 'O contrato renova-se?');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.waitForURL(VIEW_URL);

    expect(sent(contracts, 'PATCH', DRAFT_PATH)[0]?.body).toMatchObject({
      endDate: '2029-01-31',
      renewalMonths: null,
      rentAmount: null,
      rentFrequency: null,
      roomId: null,
      startDate: '2028-02-01',
      tenantIds: [OTHER_TENANT_ID],
    });
    await expect(panel(page, 'Dados do contrato')).toContainText('01/02/2028');
  });

  test('confirms a renewal and undoes it', async ({ page }) => {
    await openContract(page, SIGNED_CONTRACT_ID);

    await expect(
      next(page).getByRole('heading', {
        name: 'A seguir: decidir a renovação',
      }),
    ).toBeVisible();
    await expect(next(page)).toContainText(
      'O contrato termina a 31/12/2026. Próximo período proposto: 01/01/2027 a 31/12/2027. Prazo para avisar: 01/09/2026.',
    );

    await page.getByRole('button', { name: 'Confirmar renovação' }).click();

    const form = panel(page, 'Confirmar renovação');

    await expect(form).toContainText('01/01/2027 a 31/12/2027');

    await form.getByRole('button', { name: 'Confirmar renovação' }).click();

    await expect(page.getByRole('status').first()).toContainText('Renovação confirmada.');
    expect(sent(contracts, 'POST', `${SIGNED_PATH}/renewals`)[0]?.body).toEqual({
      noticeDeadline: null,
    });
    await expect(panel(page, 'Renovações confirmadas')).toContainText('01/01/2027 a 31/12/2027');
    await expect(next(page)).toContainText('01/01/2028 a 31/12/2028');

    await page.getByRole('button', { name: 'Anular a última renovação' }).click();

    await expect(page.getByRole('status').first()).toContainText('Última renovação anulada.');
    await expect(next(page)).toContainText('01/01/2027 a 31/12/2027');
  });

  test('confirms the last renewal of a contract', async ({ page }) => {
    await openContract(page, SIGNED_CONTRACT_ID);
    await page.getByRole('button', { name: 'Confirmar renovação' }).click();
    await page.getByLabel('Não renovar mais').check();

    await expect(page.getByLabel('Prazo de aviso no novo período')).toHaveCount(0);

    await panel(page, 'Confirmar renovação')
      .getByRole('button', { name: 'Confirmar renovação' })
      .click();

    await expect(
      next(page).getByRole('heading', { name: 'Nada a decidir por agora' }),
    ).toBeVisible();
    await expect(next(page)).toContainText('O contrato está em curso até 31/12/2027.');
    expect(sent(contracts, 'POST', `${SIGNED_PATH}/renewals`)[0]?.body).toEqual({
      noticeDeadline: null,
      renewalMonths: null,
    });
  });

  test('asks for the letter of a non-renewal and shows it once saved', async ({ page }) => {
    const documents = createDocuments();

    await mockDocuments(page, documents);
    await openContract(page, SIGNED_CONTRACT_ID);
    await page.getByRole('button', { name: 'Registar não renovação' }).click();
    await panel(page, 'Registar não renovação')
      .getByRole('button', { name: 'Registar não renovação' })
      .click();

    const question = next(page).getByText('Quer guardar a carta que enviou?');

    await expect(question).toBeVisible();

    await page.getByRole('button', { name: 'Agora não' }).click();

    await expect(question).toHaveCount(0);

    // The button stays, so that the letter can still be saved later.
    await next(page).getByRole('link', { name: 'Guardar a carta' }).click();
    await page.waitForURL(/\/documents\/new\/?\?.*letterType=non_renewal/);
    await page.getByRole('button', { name: 'Guardar a carta' }).click();

    await expect(page.locator(ALERT)).toHaveText('Escolha um ficheiro para continuar.');

    await saveLetter(page);

    expect(documents.requests.find((request) => request.method === 'POST')).toMatchObject({
      name: encodeURIComponent('Carta de não renovação'),
      query: `?recordType=contract&recordId=${SIGNED_CONTRACT_ID}&letterType=non_renewal`,
    });

    await page.getByRole('link', { name: 'Voltar ao contrato' }).click();
    await page.waitForURL(VIEW_URL);

    await expect(next(page).locator('.records__item')).toContainText('Carta de não renovação');
    await expect(next(page).getByRole('link', { name: 'Guardar a carta' })).toHaveCount(0);

    const download = page.waitForEvent('download');

    await next(page)
      .getByRole('button', { name: /^Descarregar/ })
      .click();

    expect((await download).suggestedFilename()).toBe('Carta de não renovação.pdf');
  });

  test('offers no letter to a person who cannot save documents', async ({ page }) => {
    const signed = contracts.contracts.find(({ id }) => id === SIGNED_CONTRACT_ID);

    if (signed) {
      signed.nonRenewal = { intendedEndDate: '2026-12-31', noticeSentDate: '2026-12-01' };
    }

    backend.accounts = [memberAccount({ ...access('editor'), documents: 'viewer' })];
    await mockDocuments(page, createDocuments());
    await openContract(page, SIGNED_CONTRACT_ID);

    await expect(panel(page, 'Documentos').locator('.records__item')).toHaveCount(1);
    await expect(next(page)).toContainText('Não renovação registada');
    await expect(page.getByRole('link', { name: 'Guardar a carta' })).toHaveCount(0);
  });

  test('records a non-renewal and removes it', async ({ page }) => {
    await openContract(page, SIGNED_CONTRACT_ID);
    await page.getByRole('button', { name: 'Registar não renovação' }).click();

    const form = panel(page, 'Registar não renovação');

    await expect(form.getByLabel('Data em que o aviso foi enviado')).toHaveValue('2026-12-08');
    await expect(form.getByLabel('Último dia do contrato')).toHaveValue('2026-12-31');

    await form.getByRole('button', { name: 'Registar não renovação' }).click();

    await expect(
      next(page).getByRole('heading', { name: 'Não renovação registada' }),
    ).toBeVisible();
    await expect(next(page)).toContainText(
      'Aviso enviado a 08/12/2026. O contrato termina a 31/12/2026.',
    );
    expect(sent(contracts, 'PUT', `${SIGNED_PATH}/non-renewal`)[0]?.body).toEqual({
      intendedEndDate: '2026-12-31',
      noticeSentDate: '2026-12-08',
    });
    await expect(page.getByRole('button', { name: 'Voltar a rascunho para corrigir' })).toHaveCount(
      0,
    );

    await page.getByRole('button', { name: 'Anular não renovação' }).click();

    await expect(
      next(page).getByRole('heading', {
        name: 'A seguir: decidir a renovação',
      }),
    ).toBeVisible();
  });

  test('records an early end and removes it', async ({ page }) => {
    await openContract(page, SIGNED_CONTRACT_ID);
    await page.getByRole('button', { name: 'Registar fim antecipado' }).click();

    const form = panel(page, 'Registar fim antecipado');

    await expect(form).toContainText('Tem de ser antes do fim previsto, que é 31/12/2026.');

    await form.getByRole('button', { name: 'Registar fim antecipado' }).click();

    await expect(form.getByText('Este campo é obrigatório.')).toBeVisible();

    await form.getByLabel('Último dia do contrato').fill('2026-12-20');
    await form.getByRole('button', { name: 'Registar fim antecipado' }).click();

    await expect(
      next(page).getByRole('heading', { name: 'Fim antecipado registado' }),
    ).toBeVisible();
    await expect(next(page)).toContainText('O contrato termina a 20/12/2026.');
    expect(sent(contracts, 'PUT', `${SIGNED_PATH}/early-end`)[0]?.body).toEqual({
      date: '2026-12-20',
    });

    await page.getByRole('button', { name: 'Anular fim antecipado' }).click();

    await expect(page.getByRole('status').first()).toContainText('Fim antecipado anulado.');
    await expect(page.getByRole('button', { name: 'Registar fim antecipado' })).toBeVisible();
  });

  test('returns a signed contract to draft to correct it', async ({ page }) => {
    await openContract(page, SIGNED_CONTRACT_ID);

    await expect(page.getByRole('button', { name: 'Cancelar contrato' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Voltar a rascunho para corrigir' }).click();

    await expect(page.getByRole('status').first()).toContainText('O contrato voltou a rascunho.');
    await expect(page.getByRole('button', { name: 'Assinar contrato' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Apagar rascunho' })).toBeVisible();
  });

  test('changes only the occupants and the renewal of a signed contract', async ({ page }) => {
    await openContract(page, SIGNED_CONTRACT_ID);
    await page.getByRole('link', { name: 'Alterar ocupantes e renovação' }).click();

    await expect(page.getByText('Passo 1 de 2')).toBeVisible();
    await expect(page.getByText('Este contrato está assinado.')).toBeVisible();

    await page.getByLabel('Outros adultos').fill('1');
    await page.getByLabel('Sim', { exact: true }).check();
    await proceed(page, 'O contrato renova-se?');

    await expect(page.getByLabel('Sim, renova-se')).toBeChecked();

    await page.getByLabel('Duração de cada renovação').fill('6');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.waitForURL(VIEW_URL);

    expect(sent(contracts, 'PATCH', SIGNED_PATH)[0]?.body).toEqual({
      children: null,
      noticeDeadline: '2026-09-01',
      otherAdults: 1,
      pets: 'yes',
      renewalMonths: 6,
    });
    await expect(panel(page, 'Dados do contrato')).toContainText('A cada 6 meses');
  });

  test('lets a viewer read without offering changes', async ({ page }) => {
    backend.accounts = [memberAccount(access('viewer'))];

    await page.goto('/contracts');

    await expect(page.getByRole('link', { name: SPACE_NAME })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Novo contrato' })).toHaveCount(0);

    await openContract(page, SIGNED_CONTRACT_ID);

    await expect(next(page)).toContainText('Próximo período proposto');
    await expect(page.getByRole('button', { name: 'Confirmar renovação' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Alterar ocupantes e renovação' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Outras ações' })).toHaveCount(0);

    await page.goto('/contracts/new');

    await expect(page.getByText('precisa de ser editor em Contratos')).toBeVisible();
  });

  test('explains a contract that does not exist', async ({ page }) => {
    await page.goto('/contracts/view?id=missing');

    await expect(page.locator(ALERT)).toContainText('Este registo não existe ou foi eliminado.');
  });
});
