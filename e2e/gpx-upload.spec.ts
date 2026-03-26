import { test, expect } from '@playwright/test';

test.describe('GPX file upload', () => {
  test('can upload a GPX file and see route details', async ({ page }) => {
    await page.goto('/');

    // Upload the GPX file via the hidden file input
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles('examplemaps/helsinkihalf2026.gpx');

    // After upload, the filename should appear
    const filename = page.locator('.file-upload-filename');
    await expect(filename).toBeVisible();
    await expect(filename).toHaveText('helsinkihalf2026.gpx');

    // The distance should be shown (approximately 21 km for a half marathon)
    const distance = page.locator('.file-upload-distance');
    await expect(distance).toBeVisible();
    await expect(distance).toHaveText(/2\d\.\d+ km/);

    // The map container should appear with a Leaflet map
    const leafletContainer = page.locator('.leaflet-container');
    await expect(leafletContainer).toBeVisible();

    // The pace editor should appear
    const paceEditor = page.locator('.pace-editor');
    await expect(paceEditor).toBeVisible();

    // The elevation profile should appear
    const elevationProfile = page.locator('.elevation-profile');
    await expect(elevationProfile).toBeVisible();
  });
});
