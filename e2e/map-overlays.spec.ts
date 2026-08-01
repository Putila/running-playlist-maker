import { test, expect, type Page } from '@playwright/test';

/**
 * The map overlay controls and the songs-on-the-route colouring.
 *
 * Every test here exists because of a bug the user hit and the suite did not:
 * the fullscreen Close button and the map-style sheet were both painted over by
 * Leaflet's own panes, and nothing in the suite asserted that an overlay control
 * was actually reachable. Note that toBeVisible() is not enough on its own — it
 * ignores occlusion — so these use click() (which hit-tests) and an explicit
 * elementFromPoint check.
 */

function tabs(page: Page) {
  return page.getByRole('navigation', { name: 'Main' });
}

/**
 * Simulated notch, in CSS pixels. iOS reports roughly this for
 * env(safe-area-inset-top) on a notched phone, and index.html opts into
 * viewport-fit=cover, so the page really does paint underneath it.
 *
 * A headless browser reports a zero inset, which is why this whole class of bug
 * survived the suite: nothing in the DOM covers the button, so a hit test says
 * it is fine while a real phone hides it behind the status bar.
 */
const SIMULATED_SAFE_TOP = 47;

async function withSimulatedNotch(page: Page) {
  await page.addInitScript((inset) => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = `:root { --safe-top: ${inset}px !important; }`;
      document.head.appendChild(style);
    });
  }, SIMULATED_SAFE_TOP);
}

async function loadExampleRoute(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /helsinki half/i }).first().click();
  await expect(page.locator('.topbar')).toContainText(/21\.\d\d km/, {
    timeout: 15_000,
  });
}

/**
 * Let an element's CSS animations finish. A sheet slides up over 240ms, and its
 * centre point is still off the bottom of the viewport partway through, so a
 * hit test taken too early measures nothing rather than the sheet.
 */
async function waitForAnimations(page: Page, selector: string) {
  await page
    .locator(selector)
    .evaluate((element) =>
      Promise.all(element.getAnimations().map((animation) => animation.finished)),
    );
}

/**
 * Assert nothing is painted over an element's centre.
 *
 * This is the check that would have caught the z-index collision: the button was
 * laid out, sized and "visible" by every other measure, but a km bubble from
 * Leaflet's marker pane (z-index 600, against our 500) sat on top of it.
 */
async function assertNothingOnTopOf(page: Page, selector: string) {
  const covering = await page.evaluate((sel) => {
    const element = document.querySelector(sel);
    if (!element) return 'element not found';
    const box = element.getBoundingClientRect();
    const hit = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    );
    if (!hit) return 'nothing at that point';
    if (hit === element || element.contains(hit)) return null;
    return `${hit.tagName.toLowerCase()}.${hit.className}`;
  }, selector);

  expect(covering, `${selector} is covered by another element`).toBeNull();
}

test.describe('Fullscreen map controls', () => {
  test('the close button is on top of the map and exits fullscreen', async ({
    page,
  }) => {
    await loadExampleRoute(page);

    await page.getByRole('button', { name: /expand map/i }).click();
    await expect(page.locator('.map-panel-full')).toBeVisible();

    const close = page.locator('.route-map-close');
    await expect(close).toBeVisible();
    await assertNothingOnTopOf(page, '.route-map-close');

    // click() hit-tests, so this fails outright if a marker intercepts it.
    await close.click();
    await expect(page.locator('.map-panel-full')).toHaveCount(0);
  });

  test('every overlay control clears the notch in fullscreen', async ({ page }) => {
    await withSimulatedNotch(page);
    await loadExampleRoute(page);

    await page.getByRole('button', { name: /expand map/i }).click();
    await expect(page.locator('.map-panel-full')).toBeVisible();

    const tops = await page
      .locator('.map-panel-controls > *')
      .evaluateAll((elements) =>
        elements.map((element) => ({
          label: element.className,
          top: element.getBoundingClientRect().top,
        })),
      );

    expect(tops.length).toBeGreaterThan(0);
    for (const control of tops) {
      expect(
        control.top,
        `${control.label} starts at ${control.top}px, inside the ${SIMULATED_SAFE_TOP}px safe area`,
      ).toBeGreaterThanOrEqual(SIMULATED_SAFE_TOP);
    }
  });

  test('the map-style sheet opens over a fullscreen map', async ({ page }) => {
    await loadExampleRoute(page);

    await page.getByRole('button', { name: /expand map/i }).click();
    await expect(page.locator('.map-panel-full')).toBeVisible();

    const layers = page.getByRole('button', { name: /map style/i });
    await assertNothingOnTopOf(page, '.map-panel-controls .map-fab');
    await layers.click();

    // The sheet has to be reachable, not merely present in the DOM.
    const sheet = page.getByRole('dialog', { name: 'Map style' });
    await expect(sheet).toBeVisible();
    await waitForAnimations(page, '.sheet');
    await assertNothingOnTopOf(page, '.sheet');

    await page.getByRole('button', { name: 'Topo' }).click();
    await expect(sheet).toHaveCount(0);
    // Still fullscreen: picking a style must not drop the map out of it.
    await expect(page.locator('.map-panel-full')).toBeVisible();
  });

  test('the style sheet also opens with the map inline', async ({ page }) => {
    await loadExampleRoute(page);

    await page.getByRole('button', { name: /map style/i }).click();
    const sheet = page.getByRole('dialog', { name: 'Map style' });
    await expect(sheet).toBeVisible();
    await waitForAnimations(page, '.sheet');
    await assertNothingOnTopOf(page, '.sheet');
  });
});

// ---------------------------------------------------------------------------
// Songs on the route
// ---------------------------------------------------------------------------

const STUB_PLAYLIST = {
  id: 'e2e-playlist',
  name: 'Race Day Test Mix',
  images: [],
  tracks: { total: 12 },
  snapshot_id: 'e2e-snapshot',
};

/** Twelve tracks of 3:30, so the playlist deliberately runs out before 21 km. */
const STUB_TRACKS = Array.from({ length: 12 }, (_, i) => ({
  track: {
    id: `track-${i + 1}`,
    name: `Test Track ${i + 1}`,
    uri: `spotify:track:track-${i + 1}`,
    artists: [{ name: `Test Artist ${i + 1}` }],
    album: { images: [] },
    duration_ms: 210_000,
  },
}));

/**
 * Put the app in a logged-in state with a fixed playlist, so the songs-on-map
 * feature can be proven without a real Spotify account. Storage keys come from
 * STORAGE_KEYS in src/utils/spotify.ts; the tracks endpoint is `/items`, not the
 * deprecated `/tracks`.
 */
async function stubSpotify(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('spotify_access_token', 'e2e-access-token');
    localStorage.setItem('spotify_refresh_token', 'e2e-refresh-token');
    localStorage.setItem(
      'spotify_token_expires_at',
      String(Date.now() + 3_600_000),
    );
  });

  await page.route('**/api.spotify.com/v1/me/playlists*', (route) =>
    route.fulfill({ json: { items: [STUB_PLAYLIST], next: null } }),
  );

  await page.route('**/api.spotify.com/v1/playlists/*/items*', (route) =>
    route.fulfill({ json: { items: STUB_TRACKS, next: null } }),
  );
}

async function importStubPlaylist(page: Page) {
  await tabs(page).getByRole('button', { name: 'Music' }).click();
  await page.getByRole('button', { name: /Race Day Test Mix/ }).click();
  await expect(page.getByText('Test Track 1').first()).toBeVisible();
}

test.describe('Songs on the route', () => {
  test('an imported playlist colours the route and fills the strip', async ({
    page,
  }) => {
    await stubSpotify(page);
    await loadExampleRoute(page);
    await importStubPlaylist(page);

    await tabs(page).getByRole('button', { name: 'Route' }).click();

    // One block per song, and the same twelve stretches drawn on the map on top
    // of the base line and its casing.
    await expect(page.locator('.song-strip-block')).toHaveCount(12);
    expect(
      await page.locator('.leaflet-overlay-pane path').count(),
    ).toBeGreaterThanOrEqual(12);

    // The strip is the legend: tapping a block names the song.
    await page.locator('.song-strip-block').nth(2).click();
    await expect(page.locator('.song-strip-detail')).toContainText(
      'Test Track 3',
    );

    // Twelve 3:30 tracks cannot cover a 1:52 half, so the tail is flagged.
    await expect(page.locator('.song-strip-uncovered')).toBeVisible();
  });

  test('the route-only view keeps the song strip', async ({ page }) => {
    await stubSpotify(page);
    await loadExampleRoute(page);
    await importStubPlaylist(page);

    await tabs(page).getByRole('button', { name: 'Route' }).click();
    await page.getByRole('tab', { name: 'Route', exact: true }).click();

    await expect(page.locator('.song-strip-block')).toHaveCount(12);
  });

  test('without a playlist the route says where to get one', async ({ page }) => {
    await loadExampleRoute(page);

    await expect(page.locator('.route-song-hint')).toContainText(
      /Import a playlist on the Music tab/i,
    );
    await expect(page.locator('.song-strip-block')).toHaveCount(0);
  });
});
