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

  // The switcher lives in app Settings, not race setup: language belongs to the
  // app rather than to the event being planned.
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Suomi' }).click();

  // Tab bar and the sheet itself both switch without a reload.
  await expect(page.getByRole('navigation')).toContainText('Reitti');
  await expect(page.getByRole('dialog')).toContainText('Asetukset');
  await page.getByRole('button', { name: 'Sulje' }).click();
  // Distance now uses a Finnish decimal comma.
  await expect(page.locator('.topbar-subtitle')).toContainText('21,42 km');

  // A long date formatted through Intl, not a hardcoded en-GB string. Race setup
  // is the sheet that shows it.
  await page.getByRole('button', { name: 'Kilpailun tiedot' }).click();
  await expect(page.getByRole('dialog')).toContainText('elokuuta 2026');
  await expect(page.getByRole('dialog')).toContainText('päivää jäljellä');
  await page.getByRole('button', { name: 'Sulje' }).click();

  // Screens beyond the shell are translated too, including prose generated in
  // pure logic rather than written into a component.
  await page.getByRole('navigation').getByRole('button', { name: 'Ravinto' }).click();
  await expect(page.locator('.fuel-timeline')).toContainText('Geeli 1/');
  await page.getByRole('navigation').getByRole('button', { name: 'Vauhti' }).click();
  await expect(page.getByRole('heading', { name: /askeltiheys|Askeltiheys/ })).toBeVisible();

  // And it survives a reload.
  await page.reload();
  await expect(page.getByRole('navigation')).toContainText('Reitti');
});
