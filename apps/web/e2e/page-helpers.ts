import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

/** A small phone screen, to check that pages fit without scrolling sideways. */
export const PHONE = { height: 800, width: 390 };

/** The panel with the given title. */
export function panel(page: Page, title: string): Locator {
  return page.locator('.panel', {
    has: page.getByRole('heading', { exact: true, name: title }),
  });
}

/** The box that suggests the next step. */
export function next(page: Page): Locator {
  return page.locator('.next');
}

/** Follows the link and expects the page it opens to have the same title. */
export async function openLink(page: Page, name: string, url: RegExp): Promise<void> {
  await page.getByRole('link', { name }).click();
  await page.waitForURL(url);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
}

const LETTER = {
  buffer: Buffer.from('%PDF-1.7 carta'),
  mimeType: 'application/pdf',
  name: 'digitalizacao.pdf',
};

/** On the page that saves a letter: chooses a file and saves it. */
export async function saveLetter(page: Page): Promise<void> {
  await page.getByLabel('Ficheiro').setInputFiles(LETTER);
  await page.getByRole('button', { name: 'Guardar a carta' }).click();

  await expect(page.getByRole('heading', { name: 'A carta foi guardada.' })).toBeVisible();
}

/** Moves to the next step of a form and expects its question to take the focus. */
export async function proceed(page: Page, question: string): Promise<void> {
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: question })).toBeFocused();
}

/** Presses the button with exactly this name. */
export async function press(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { exact: true, name }).click();
}

/** Saves the settings form and expects the saved notice. */
export async function saveSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByRole('status')).toHaveText('Alterações guardadas.');
}

/** Whether the page fits the screen without scrolling sideways. */
export function fitsTheScreen(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

/** Opens each page on a phone and tells whether every one fits without scrolling sideways. */
export async function fitsAPhone(page: Page, paths: string[]): Promise<boolean> {
  await page.setViewportSize(PHONE);

  const fitting: boolean[] = [];

  for (const path of paths) {
    await page.goto(path);
    await expect(page.locator('.panel').first()).toBeVisible();

    fitting.push(await fitsTheScreen(page));
  }

  return fitting.every(Boolean);
}
