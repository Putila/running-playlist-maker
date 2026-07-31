import { test, expect, type Page } from '@playwright/test';

function tabs(page: Page) {
  return page.getByRole('navigation', { name: 'Main' });
}

/** Load the bundled Helsinki Half route, the way a first-time user would. */
async function loadExampleRoute(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /helsinki half/i }).first().click();
  await expect(page.locator('.topbar')).toContainText(/21\.\d\d km/, {
    timeout: 15_000,
  });
}

test.describe('Route tab', () => {
  test('loads the example route and reports the course', async ({ page }) => {
    await loadExampleRoute(page);

    await expect(page.getByText('21.42 km').first()).toBeVisible();
    // Five drinking stations were parsed out of the GPX waypoints.
    await expect(
      page.getByRole('heading', { name: 'Aid stations' }),
    ).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();
  });

  test('uploading a GPX file works as well as the example', async ({ page }) => {
    await page.goto('/');
    await page
      .locator('input[type="file"]')
      .setInputFiles('public/examplemaps/helsinkihalf2026.gpx');
    await expect(page.locator('.topbar')).toContainText(/21\.\d\d km/, {
      timeout: 15_000,
    });
  });

  test('switches between map, route-only and linear views', async ({ page }) => {
    await loadExampleRoute(page);

    await page.getByRole('tab', { name: 'Linear' }).click();
    await expect(page.locator('.linear-route-view')).toBeVisible();

    await page.getByRole('tab', { name: 'Map' }).click();
    await expect(page.locator('.leaflet-container')).toBeVisible();
  });
});

test.describe('Pace tab', () => {
  test('a preset target produces the matching finish time and average pace', async ({
    page,
  }) => {
    await loadExampleRoute(page);
    await tabs(page).getByRole('button', { name: 'Pace' }).click();

    await page.getByRole('button', { name: '1:45', exact: true }).click();

    // 1:45:00 over 21.42 km is 4:54/km. Both must agree.
    await expect(page.locator('.topbar-metric-value')).toHaveText('1:45:00');
    await expect(page.getByText('4:54/km').first()).toBeVisible();
  });

  test('the stepper moves the target by 15 seconds', async ({ page }) => {
    await loadExampleRoute(page);
    await tabs(page).getByRole('button', { name: 'Pace' }).click();

    await page.getByRole('button', { name: '1:50', exact: true }).click();
    await expect(page.locator('.topbar-metric-value')).toHaveText('1:50:00');

    await page.getByRole('button', { name: '15 seconds slower' }).click();
    await expect(page.locator('.topbar-metric-value')).toHaveText('1:50:15');
  });

  test('compare shows three scenarios with signed deltas', async ({ page }) => {
    await loadExampleRoute(page);
    await tabs(page).getByRole('button', { name: 'Pace' }).click();
    await page.getByRole('tab', { name: 'Compare' }).click();

    await expect(page.getByText('Goal', { exact: true })).toBeVisible();
    await expect(page.getByText('Safe', { exact: true })).toBeVisible();
    await expect(page.getByText('Stretch', { exact: true })).toBeVisible();
    // Safe and Stretch sit five minutes either side of the goal.
    await expect(page.getByText('+5:00 vs Goal')).toBeVisible();

    // Riegel predictions for the standard distances.
    await expect(page.getByText('Marathon', { exact: true })).toBeVisible();
  });
});

test.describe('Fuel tab', () => {
  test('pins gels to the real drinking stations with arrival clock times', async ({
    page,
  }) => {
    await loadExampleRoute(page);
    await tabs(page).getByRole('button', { name: 'Fuel' }).click();

    // Hourly targets, always with units.
    await expect(page.getByText(/\d+ g\/h/).first()).toBeVisible();
    await expect(page.getByText(/\d+ ml\/h/).first()).toBeVisible();

    // The payoff: the station that hands out gels, with a wall-clock time.
    const schedule = page.locator('.fuel-timeline');
    await expect(schedule).toContainText('Dexal Drinking Station');
    await expect(schedule).toContainText(/1[5-7]:\d{2}/);
    await expect(schedule).toContainText('Start');
    await expect(schedule).toContainText('Finish');
  });

  test('changing body weight changes the plan', async ({ page }) => {
    await loadExampleRoute(page);
    await tabs(page).getByRole('button', { name: 'Fuel' }).click();

    const before = await page.locator('.fuel-timeline').textContent();

    await page.getByRole('button', { name: /Body mass/ }).click();
    await page.getByLabel(/Weight/).fill('95');
    await page.getByRole('button', { name: 'Close' }).click();

    await expect(page.locator('.chip-row')).toContainText('95 kg');
    await expect(page.locator('.fuel-timeline')).not.toHaveText(before ?? '');
  });

  test('the nutrition disclaimer is always present', async ({ page }) => {
    await loadExampleRoute(page);
    await tabs(page).getByRole('button', { name: 'Fuel' }).click();

    for (const view of ['In race', 'Carb load', 'Hydration']) {
      await page.getByRole('tab', { name: view }).click();
      await expect(
        page.getByText(/general sports-nutrition guidance/i),
      ).toBeVisible();
    }
  });

  test('hydration warnings are visible, not hidden behind a toggle', async ({
    page,
  }) => {
    await loadExampleRoute(page);
    await tabs(page).getByRole('button', { name: 'Fuel' }).click();
    await page.getByRole('tab', { name: 'Hydration' }).click();

    await expect(page.locator('.fuel-warnings .notice').first()).toBeVisible();
  });
});

test.describe('Plan tab', () => {
  test('merges fuel, stations and songs into one countdown and timeline', async ({
    page,
  }) => {
    await loadExampleRoute(page);
    await tabs(page).getByRole('button', { name: 'Plan' }).click();

    await expect(page.getByText('Helsinki Half Marathon').first()).toBeVisible();
    await expect(page.locator('.plan-countdown')).toContainText(
      /days to go|one day to go|Race day|has passed/,
    );
    await expect(page.getByText('Race timeline')).toBeVisible();
    await expect(page.getByText(/\d+ of \d+ done/)).toBeVisible();
  });

  test('the training view builds a week-by-week plan', async ({ page }) => {
    await loadExampleRoute(page);
    await tabs(page).getByRole('button', { name: 'Plan' }).click();
    await page.getByRole('tab', { name: 'Training' }).click();

    await expect(page.getByText(/week/i).first()).toBeVisible();
  });
});
