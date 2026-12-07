import { expect, test } from '@playwright/test';

test('displays the scaffold page', async ({ page }) => {
  const response = await page.goto('/');

  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rent Hub');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT');
});

test('serves an exported page without the html extension', async ({
  request,
}) => {
  const response = await request.get('/prototype');

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/html');
});

test('hydrates a client component and reads a record from the query string', async ({
  page,
}) => {
  await page.goto('/prototype?id=synthetic-record');

  await expect(page.getByTestId('hydrated')).toBeVisible();
  await expect(page.getByTestId('record')).toHaveText(
    'Registo: synthetic-record',
  );
});

test('navigates between exported pages without a full page load', async ({
  page,
}) => {
  await page.goto('/prototype');
  await expect(page.getByTestId('hydrated')).toBeVisible();
  await expect(page.getByTestId('record')).toHaveText(
    'Nenhum registo selecionado',
  );

  let documents = 0;

  page.on('request', (request) => {
    if (request.resourceType() === 'document') documents += 1;
  });

  await page.getByRole('link', { name: 'Voltar ao início' }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rent Hub');
  expect(documents).toBe(0);
});

test('returns the localized not-found page with a 404 status', async ({
  page,
}) => {
  const response = await page.goto('/missing/record');

  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Página não encontrada',
  );
});

test('does not serve server-only routes', async ({ request }) => {
  const response = await request.post('/prototype', { data: {} });

  expect(response.status()).toBeGreaterThanOrEqual(400);
});
