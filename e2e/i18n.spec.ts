import { test, expect } from '@playwright/test';

/**
 * The suite runs with locale: 'en-GB' pinned in playwright.config.ts, so every
 * other spec's English expectations are deterministic. This one drives the
 * switcher instead, and checks the things that are easy to get wrong: that the
 * change applies without a reload, that numbers and dates follow the language
 * rather than just the strings, and that the choice survives a reload.
 */
test('switching to Finnish translates strings, numbers and dates', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /helsinki half/i }).first().click();
  await expect(page.locator('.topbar')).toContainText(/21\.\d\d km/, { timeout: 15_000 });

  // English first.
  await expect(page.getByRole('navigation')).toContainText('Route');

  await page.getByRole('button', { name: 'Race setup' }).click();
  await page.getByRole('tab', { name: 'Suomi' }).click();

  // Tab bar and the sheet itself both switch without a reload.
  await expect(page.getByRole('navigation')).toContainText('Reitti');
  await expect(page.getByRole('dialog')).toContainText('Kilpailun tiedot');
  // A long date formatted through Intl, not a hardcoded en-GB string.
  await expect(page.getByRole('dialog')).toContainText('elokuuta 2026');
  await expect(page.getByRole('dialog')).toContainText('päivää jäljellä');

  await page.getByRole('button', { name: 'Sulje' }).click();
  // Distance now uses a Finnish decimal comma.
  await expect(page.locator('.topbar-subtitle')).toContainText('21,42 km');

  // And it survives a reload.
  await page.reload();
  await expect(page.getByRole('navigation')).toContainText('Reitti');
});
