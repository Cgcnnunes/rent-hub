import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { THEME_STORAGE_KEY } from '../app/_lib';

import { createBackend, mockApi } from './backend';
import type { Backend } from './backend';
import { saveSettings } from './page-helpers';

const THEMES = ['ledger', 'atlantic', 'bento', 'casa', 'dark'];
const TEXT_CONTRAST = 4.5;
const GRAPHIC_CONTRAST = 3;

// Foreground token, background token, and the WCAG AA minimum for that use.
const PAIRS: [string, string, number][] = [
  ['ink', 'canvas', TEXT_CONTRAST],
  ['ink', 'surface', TEXT_CONTRAST],
  ['muted', 'canvas', TEXT_CONTRAST],
  ['muted', 'surface', TEXT_CONTRAST],
  ['accent', 'surface', TEXT_CONTRAST],
  ['accent', 'canvas', TEXT_CONTRAST],
  ['accent', 'accent-soft', TEXT_CONTRAST],
  ['ink', 'accent-soft', TEXT_CONTRAST],
  ['accent-ink', 'accent', TEXT_CONTRAST],
  ['nav-ink', 'nav', TEXT_CONTRAST],
  ['nav-muted', 'nav', TEXT_CONTRAST],
  ['nav-ink', 'nav-active', TEXT_CONTRAST],
  ['danger', 'danger-soft', TEXT_CONTRAST],
  ['disabled-ink', 'canvas', TEXT_CONTRAST],
  ['focus', 'canvas', GRAPHIC_CONTRAST],
  ['focus', 'surface', GRAPHIC_CONTRAST],
  ['muted', 'surface', GRAPHIC_CONTRAST],
];

// The production build shortens colors such as #ffffff to #fff.
function fullHex(color: string): string {
  return color.length === 4
    ? `#${[...color.slice(1)].map((digit) => digit + digit).join('')}`
    : color;
}

function luminance(color: string): number {
  const hex = fullHex(color);
  const channels = [1, 3, 5].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;

    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(first: string, second: string): number {
  const [light, dark] = [luminance(first), luminance(second)].sort(
    (left, right) => right - left,
  );

  return (light + 0.05) / (dark + 0.05);
}

function shownTheme(page: Page): Promise<string | null> {
  return page.locator('html').getAttribute('data-theme');
}

function cachedTheme(page: Page): Promise<string | null> {
  return page.evaluate(
    (key) => window.localStorage.getItem(key),
    THEME_STORAGE_KEY,
  );
}

test.describe('themes', () => {
  let backend: Backend;

  test.beforeEach(async ({ page }) => {
    backend = createBackend();

    await mockApi(page, backend);
  });

  test('shows Ledger to an anonymous visitor', async ({ page }) => {
    backend.signedIn = false;

    await page.goto('/sign-in');

    expect(await shownTheme(page)).toBe('ledger');
    expect(await cachedTheme(page)).toBeNull();
  });

  test('offers the five themes with the saved one marked', async ({ page }) => {
    await page.goto('/settings');

    const picker = page.getByRole('group', { name: 'Tema' });

    await expect(picker.getByRole('radio')).toHaveCount(5);
    await expect(picker.getByRole('radio', { name: /Ledger/ })).toBeChecked();
    await expect(picker.getByText('Guardado', { exact: true })).toHaveCount(1);
    await expect(
      picker.locator('label', { hasText: 'Guardado' }),
    ).toContainText('Ledger');
    expect(await shownTheme(page)).toBe('ledger');
  });

  test('previews at once and discards an unsaved choice on leaving', async ({
    page,
  }) => {
    await page.setViewportSize({ height: 800, width: 1280 });
    await page.goto('/settings');
    await page.getByRole('radio', { name: /Dark/ }).check();

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(backend.requests.some((request) => request.method === 'PATCH')).toBe(
      false,
    );
    expect(await cachedTheme(page)).toBe('ledger');

    await page.getByRole('link', { name: 'Painel' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Painel' }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'ledger');
  });

  test('saves a theme and shows it after reload and on another device', async ({
    browser,
    page,
  }) => {
    await page.goto('/settings');
    await page.getByRole('radio', { name: /Casa/ }).check();
    await saveSettings(page);
    expect(backend.requests.at(-1)?.body).toMatchObject({ theme: 'casa' });
    await expect(page.locator('label', { hasText: 'Guardado' })).toContainText(
      'Casa',
    );
    expect(await cachedTheme(page)).toBe('casa');

    await page.reload();

    await expect(page.getByRole('radio', { name: /Casa/ })).toBeChecked();
    expect(await shownTheme(page)).toBe('casa');

    const otherDevice = await browser.newPage();

    await mockApi(otherDevice, backend);
    await otherDevice.goto('/dashboard');

    await expect(otherDevice.locator('html')).toHaveAttribute(
      'data-theme',
      'casa',
    );

    await otherDevice.close();
  });

  test('keeps the theme when the account changes', async ({ page }) => {
    backend.preferences.theme = 'bento';

    await page.goto('/dashboard');
    await page.getByLabel('Conta', { exact: true }).selectOption('shared');

    await expect(page.getByText('Casas da Ana', { exact: true })).toBeVisible();
    expect(await shownTheme(page)).toBe('bento');
  });

  test('prefers the saved theme over a conflicting browser cache', async ({
    page,
  }) => {
    backend.preferences.theme = 'bento';

    await page.goto('/sign-in');
    await page.evaluate(
      (key) => window.localStorage.setItem(key, 'dark'),
      THEME_STORAGE_KEY,
    );
    await page.goto('/dashboard');

    await expect(
      page.getByRole('heading', { level: 1, name: 'Painel' }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'bento');
    expect(await cachedTheme(page)).toBe('bento');
  });

  test('applies the cached theme before the session has loaded', async ({
    page,
  }) => {
    backend.preferences.theme = 'dark';

    await page.goto('/dashboard');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    let release = (): void => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });

    await page.route('**/api/v1/me', async (route) => {
      await held;
      await route.fallback();
    });
    await page.reload();

    await expect(page.getByRole('status')).toHaveText('A carregar…');
    expect(await shownTheme(page)).toBe('dark');

    release();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Painel' }),
    ).toBeVisible();
  });

  test('ignores a cached value that is not a theme', async ({ page }) => {
    backend.signedIn = false;

    await page.goto('/sign-in');
    await page.evaluate(
      (key) => window.localStorage.setItem(key, 'neon"><script>'),
      THEME_STORAGE_KEY,
    );
    await page.reload();

    expect(await shownTheme(page)).toBe('ledger');
  });

  test('clears the cache and returns to Ledger at sign-out', async ({
    page,
  }) => {
    backend.preferences.theme = 'atlantic';

    await page.goto('/dashboard');
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      'atlantic',
    );
    await page.getByRole('button', { name: 'Terminar sessão' }).click();

    await expect(page).toHaveURL(/\/sign-in$/);
    expect(await cachedTheme(page)).toBeNull();
    expect(await shownTheme(page)).toBe('ledger');

    await page.reload();

    expect(await shownTheme(page)).toBe('ledger');
  });

  test('reports a failed save and does not present the choice as saved', async ({
    page,
  }) => {
    backend.failPreferences = true;

    await page.goto('/settings');
    await page.getByRole('radio', { name: /Dark/ }).check();
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.locator('.notice[role=alert]')).toHaveText(
      'Não foi possível concluir o pedido. Tente novamente.',
    );
    await expect(page.getByRole('radio', { name: /Dark/ })).toBeChecked();
    await expect(page.locator('label', { hasText: 'Guardado' })).toContainText(
      'Ledger',
    );
    expect(await cachedTheme(page)).toBe('ledger');

    await page.reload();

    await expect(page.getByRole('radio', { name: /Ledger/ })).toBeChecked();
    expect(await shownTheme(page)).toBe('ledger');
  });

  test('can be chosen with the keyboard', async ({ page }) => {
    await page.goto('/settings');

    const ledger = page.getByRole('radio', { name: /Ledger/ });

    await ledger.focus();
    await page.keyboard.press('ArrowRight');

    await expect(page.getByRole('radio', { name: /Atlantic/ })).toBeChecked();
    await expect(page.getByRole('radio', { name: /Atlantic/ })).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute(
      'data-theme',
      'atlantic',
    );

    const outline = await page
      .locator('label', { hasText: 'Atlantic' })
      .evaluate((element) => getComputedStyle(element).outlineStyle);

    expect(outline).toBe('solid');
  });

  for (const theme of THEMES) {
    test(`meets WCAG AA contrast in the ${theme} theme`, async ({ page }) => {
      backend.preferences.theme = theme;

      await page.goto('/dashboard');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

      const tokens = await page.evaluate(
        (names) => {
          const style = getComputedStyle(document.documentElement);

          return Object.fromEntries(
            names.map((name) => [
              name,
              style.getPropertyValue(`--color-${name}`).trim(),
            ]),
          );
        },
        [
          ...new Set(
            PAIRS.flatMap(([foreground, background]) => [
              foreground,
              background,
            ]),
          ),
        ],
      );

      for (const [foreground, background, minimum] of PAIRS) {
        expect(
          contrast(tokens[foreground], tokens[background]),
          `${foreground} on ${background}`,
        ).toBeGreaterThanOrEqual(minimum);
      }
    });
  }

  test('keeps the same structure and navigation in every theme', async ({
    page,
  }) => {
    await page.setViewportSize({ height: 800, width: 1280 });

    const layouts: string[] = [];

    for (const theme of THEMES) {
      backend.preferences.theme = theme;

      await page.goto('/dashboard');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

      const navigation = page.getByRole('navigation', {
        name: 'Navegação principal',
      });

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

      layouts.push(
        await page.evaluate(() =>
          ['.side', '.topbar', '.content', '.cards']
            .map((selector) => {
              const box = document
                .querySelector(selector)
                ?.getBoundingClientRect();

              return `${selector}:${box?.x},${box?.y},${box?.width}`;
            })
            .join(' '),
        ),
      );
    }

    expect(new Set(layouts).size).toBe(1);
  });
});
