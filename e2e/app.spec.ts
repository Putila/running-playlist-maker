import { test, expect } from '@playwright/test';

test.describe('Core app functionality', () => {
  test('page loads with correct title', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Running Playlist Maker');
  });

  test('header is visible with app title', async ({ page }) => {
    await page.goto('/');
    const header = page.locator('.app-header');
    await expect(header).toBeVisible();

    const title = page.locator('.app-title');
    await expect(title).toHaveText('Running Playlist Maker');
  });

  test('file upload zone is visible with correct text', async ({ page }) => {
    await page.goto('/');
    const uploadZone = page.locator('.file-upload-zone');
    await expect(uploadZone).toBeVisible();

    const uploadText = page.locator('.file-upload-text');
    await expect(uploadText).toHaveText('Drop a GPX file here or click to browse');
  });

  test('Spotify connect button is visible', async ({ page }) => {
    await page.goto('/');
    const spotifyButton = page.locator('.btn-spotify');
    await expect(spotifyButton).toBeVisible();
    await expect(spotifyButton).toHaveText(/Connect to Spotify/);
  });

  test('right panel shows "Connect to Spotify" message when not authenticated', async ({ page }) => {
    await page.goto('/');
    const placeholder = page.locator('.panel-placeholder');
    await expect(placeholder).toBeVisible();
    await expect(placeholder).toHaveText(
      'Connect to Spotify to browse your playlists and map songs to your route.'
    );
  });
});
