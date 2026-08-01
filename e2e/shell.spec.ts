import { test, expect } from '@playwright/test';

/** The bottom tab bar (a left rail from 900px, same accessible name). */
function tabs(page: import('@playwright/test').Page) {
  return page.getByRole('navigation', { name: 'Main' });
}

test.describe('App shell', () => {
  test('loads with the race name and a finish time in the header', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('mara-helper');

    const header = page.locator('.topbar');
    await expect(header).toBeVisible();
    await expect(header).toContainText('Helsinki Half Marathon');
    // Default target is 1:52:30 until a route or a new target changes it.
    await expect(header.locator('.topbar-metric-value')).toHaveText(/\d:\d{2}:\d{2}/);
  });

  test('every tab is reachable and switches the content', async ({ page }) => {
    await page.goto('/');

    for (const name of ['Pace', 'Music', 'Fuel', 'Plan', 'Route']) {
      await tabs(page).getByRole('button', { name }).click();
      await expect(
        tabs(page).getByRole('button', { name }),
      ).toHaveAttribute('aria-current', 'page');
    }
  });

  test('remembers the open tab across a reload', async ({ page }) => {
    await page.goto('/');
    await tabs(page).getByRole('button', { name: 'Fuel' }).click();
    await expect(page.locator('.fuel-screen')).toBeVisible();

    await page.reload();
    await expect(page.locator('.fuel-screen')).toBeVisible();
  });

  test('race setup persists what you change', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Race setup' }).click();

    const name = page.getByRole('textbox', { name: 'Race name', exact: true });
    await name.fill('Helsinki Half 2026 with the lads');
    await page.getByRole('button', { name: 'Close' }).click();

    await page.reload();
    await expect(page.locator('.topbar')).toContainText('with the lads');
  });

  test('never scrolls sideways on a phone', async ({ page }) => {
    await page.goto('/');
    for (const name of ['Route', 'Pace', 'Music', 'Fuel', 'Plan']) {
      await tabs(page).getByRole('button', { name }).click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `${name} tab overflows horizontally`).toBeLessThanOrEqual(1);
    }
  });

  test('serves a web app manifest so it installs to a home screen', async ({
    page,
    request,
  }) => {
    await page.goto('/');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      'href',
      '/manifest.webmanifest',
    );
    const manifest = await request.get('/manifest.webmanifest');
    expect(manifest.ok()).toBeTruthy();
    expect((await manifest.json()).display).toBe('standalone');
  });
});
