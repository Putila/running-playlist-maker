import { test, expect } from '@playwright/test';

test.describe('Pace editor', () => {
  // Upload the GPX file before each test so the pace editor is visible
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles('examplemaps/helsinkihalf2026.gpx');

    // Wait for the pace editor to appear
    await expect(page.locator('.pace-editor')).toBeVisible();
  });

  test('pace editor shows correct number of km rows', async ({ page }) => {
    // A half marathon is ~21 km, so there should be 21 or 22 rows in the pace table
    const rows = page.locator('.pace-table tbody tr');
    const rowCount = await rows.count();
    // The Helsinki half marathon is approximately 21 km
    // There should be one row per full km plus potentially a partial last km
    expect(rowCount).toBeGreaterThanOrEqual(21);
    expect(rowCount).toBeLessThanOrEqual(22);
  });

  test('can change the "Set all" pace and all rows update', async ({ page }) => {
    // Change the "Set all" input to 6:00
    const setAllInput = page.locator('.pace-set-all input.pace-input');
    await setAllInput.fill('6:00');

    // Click the Apply button
    const applyButton = page.locator('.pace-set-all .btn-small');
    await applyButton.click();

    // All pace inputs in the table should now show 6:00
    const paceInputs = page.locator('.pace-table tbody .pace-input');
    const count = await paceInputs.count();
    for (let i = 0; i < count; i++) {
      await expect(paceInputs.nth(i)).toHaveValue('6:00');
    }
  });

  test('can edit individual km pace', async ({ page }) => {
    // First set all paces to 5:30 so we have a known baseline
    const setAllInput = page.locator('.pace-set-all input.pace-input');
    await setAllInput.fill('5:30');
    await page.locator('.pace-set-all .btn-small').click();

    // Change the first row's pace to 4:30
    const firstPaceInput = page.locator('.pace-table tbody tr').first().locator('.pace-input');
    await firstPaceInput.fill('4:30');
    await firstPaceInput.press('Enter');

    // The first row should show 4:30
    await expect(firstPaceInput).toHaveValue('4:30');

    // The second row should still show 5:30
    const secondPaceInput = page.locator('.pace-table tbody tr').nth(1).locator('.pace-input');
    await expect(secondPaceInput).toHaveValue('5:30');
  });

  test('total time is displayed and updates when pace changes', async ({ page }) => {
    // The total time should be visible
    const totalTime = page.locator('.pace-total');
    await expect(totalTime).toBeVisible();
    await expect(totalTime).toHaveText(/Total: \d+:\d{2}(:\d{2})?/);

    // Record the initial total time text
    const initialText = await totalTime.textContent();

    // Change all paces to a different value to see the total update
    const setAllInput = page.locator('.pace-set-all input.pace-input');
    await setAllInput.fill('7:00');
    await page.locator('.pace-set-all .btn-small').click();

    // The total time should have changed
    const updatedText = await totalTime.textContent();
    expect(updatedText).not.toBe(initialText);
    await expect(totalTime).toHaveText(/Total: \d+:\d{2}(:\d{2})?/);
  });
});
