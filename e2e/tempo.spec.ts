import { test, expect, type Page } from '@playwright/test';

/**
 * Tempo matching end to end, with both Spotify and Deezer stubbed so no account
 * and no real network are needed.
 *
 * Deezer is reached by JSONP, so the stub intercepts the <script> request and
 * answers with a call to the callback the app generated — which also proves the
 * JSONP plumbing works, not just the arithmetic.
 */

function tabs(page: Page) {
  return page.getByRole('navigation', { name: 'Main' });
}

/**
 * The default plan is 1:52:30 over 21.42 km, i.e. 5:15/km, which at the default
 * 178 cm gives 171 spm: one beat per step is 167-175, half time is 84-88.
 */
const IN_SYNC_BPM = 171;
const HALF_TIME_BPM = 86;
const OFF_BPM = 128;

interface StubTrack {
  isrc?: string;
  /** What Deezer will report: a number, or 'error' for no such recording. */
  deezer: number | 'error' | null;
}

const STUB_TRACKS: StubTrack[] = [
  { isrc: 'TEST00000001', deezer: IN_SYNC_BPM },
  { isrc: 'TEST00000002', deezer: IN_SYNC_BPM },
  { isrc: 'TEST00000003', deezer: IN_SYNC_BPM },
  { isrc: 'TEST00000004', deezer: HALF_TIME_BPM },
  { isrc: 'TEST00000005', deezer: OFF_BPM },
  { isrc: 'TEST00000006', deezer: OFF_BPM },
  { isrc: 'TEST00000007', deezer: 'error' },
  // Spotify supplied no recording code, so this can never be looked up.
  { deezer: null },
];

const PLAYLIST = {
  id: 'tempo-playlist',
  name: 'Tempo Test Mix',
  images: [],
  tracks: { total: STUB_TRACKS.length },
  snapshot_id: 'snap',
};

async function stubEverything(page: Page) {
  await page.addInitScript(() => {
    sessionStorage.setItem('spotify_access_token', 'e2e-token');
    localStorage.setItem('spotify_refresh_token', 'e2e-refresh');
    localStorage.setItem(
      'spotify_token_expires_at',
      String(Date.now() + 3_600_000),
    );
    // Deliberately NOT clearing mara_bpm_cache here: addInitScript runs on
    // every navigation, so wiping it would also wipe it on the reload the
    // persistence test depends on. Each test gets a fresh browser context, so
    // the cache starts empty anyway.
  });

  await page.route('**/api.spotify.com/v1/me/playlists*', (route) =>
    route.fulfill({ json: { items: [PLAYLIST], next: null } }),
  );

  await page.route('**/api.spotify.com/v1/playlists/*/items*', (route) =>
    route.fulfill({
      json: {
        items: STUB_TRACKS.map((stub, i) => ({
          track: {
            id: `t${i + 1}`,
            name: `Track ${i + 1}`,
            uri: `spotify:track:t${i + 1}`,
            artists: [{ name: 'Test Artist' }],
            album: { images: [] },
            duration_ms: 210_000,
            ...(stub.isrc ? { external_ids: { isrc: stub.isrc } } : {}),
          },
        })),
        next: null,
      },
    }),
  );

  await page.route('**api.deezer.com/**', (route) => {
    const url = new URL(route.request().url());
    const callback = url.searchParams.get('callback') ?? 'noop';
    const isrc = decodeURIComponent(url.pathname.replace('/track/isrc:', ''));
    const stub = STUB_TRACKS.find((candidate) => candidate.isrc === isrc);

    const payload =
      stub === undefined || stub.deezer === null || stub.deezer === 'error'
        ? { error: { type: 'DataException', message: 'no data' } }
        : { bpm: stub.deezer, preview: 'https://example.invalid/preview.mp3' };

    return route.fulfill({
      contentType: 'application/javascript',
      body: `${callback}(${JSON.stringify(payload)});`,
    });
  });
}

async function importPlaylist(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /helsinki half/i }).first().click();
  await expect(page.locator('.topbar')).toContainText(/21\.\d\d km/, {
    timeout: 15_000,
  });
  await tabs(page).getByRole('button', { name: 'Music' }).click();
  await page.getByRole('button', { name: /Tempo Test Mix/ }).click();
  await expect(page.getByText('Track 1').first()).toBeVisible();
}

test.describe('Tempo match', () => {
  test('checking tempos badges every song against its kilometre', async ({
    page,
  }) => {
    await stubEverything(page);
    await importPlaylist(page);

    const card = page.locator('.tempo-card');
    await expect(card).toContainText('171 spm target');
    // Seven distinct ISRCs; the eighth track has none.
    await expect(card.getByRole('button', { name: /Find tempos \(7 songs\)/ })).toBeVisible();
    // The download cost is stated before anything is downloaded.
    await expect(card).toContainText(/about \d+ MB of download/);

    await card.getByRole('button', { name: /Find tempos/ }).click();

    // Four match (three at 1:1, one at half time), two are off, one has no
    // Deezer entry, and one never had an ISRC.
    await expect(card.locator('.tempo-summary-value')).toHaveText('4/6', {
      timeout: 20_000,
    });

    await expect(page.locator('.song-badge-tempo-ok')).toHaveCount(4);
    await expect(page.locator('.song-badge-tempo-off')).toHaveCount(2);
    await expect(page.locator('.song-badge-tempo-unknown')).toHaveCount(2);

    // A miss says how far off it is and in which direction. 128 sits 39 below
    // the 167-175 window and 40 above the 84-88 one, so the nearer miss is the
    // one-beat-per-step window and it reads as slow.
    const miss = page.locator('.song-badge-tempo-off').first();
    await expect(miss).toContainText('128 BPM');
    await expect(miss).toContainText(/39 slow/);
  });

  test('a half-time match counts as in sync', async ({ page }) => {
    await stubEverything(page);
    await importPlaylist(page);

    await page
      .locator('.tempo-card')
      .getByRole('button', { name: /Find tempos/ })
      .click();
    await expect(page.locator('.tempo-summary-value')).toBeVisible({
      timeout: 20_000,
    });

    // 86 BPM against a 171 spm target is one beat every two steps.
    const badge = page
      .locator('.song-badge-tempo-ok')
      .filter({ hasText: '86' });
    await expect(badge).toHaveCount(1);
    await expect(badge).toHaveAttribute('title', /every two steps/);
  });

  test('tempos survive a reload without re-checking', async ({ page }) => {
    await stubEverything(page);
    await importPlaylist(page);

    await page
      .locator('.tempo-card')
      .getByRole('button', { name: /Find tempos/ })
      .click();
    await expect(page.locator('.tempo-summary-value')).toHaveText('4/6', {
      timeout: 20_000,
    });

    // Count Deezer requests from here on: a cached tempo must cost none.
    let deezerCalls = 0;
    page.on('request', (request) => {
      if (request.url().includes('api.deezer.com')) deezerCalls += 1;
    });

    await page.reload();
    await tabs(page).getByRole('button', { name: 'Music' }).click();
    await page.getByRole('button', { name: /Tempo Test Mix/ }).click();

    await expect(page.locator('.tempo-summary-value')).toHaveText('4/6');
    // No "find tempos" button, because there is nothing left to find.
    await expect(
      page.locator('.tempo-card').getByRole('button', { name: /Find tempos/ }),
    ).toHaveCount(0);
    expect(deezerCalls).toBe(0);
  });

  test('forgetting stored tempos clears the badges', async ({ page }) => {
    await stubEverything(page);
    await importPlaylist(page);

    const card = page.locator('.tempo-card');
    await card.getByRole('button', { name: /Find tempos/ }).click();
    await expect(card.locator('.tempo-summary-value')).toHaveText('4/6', {
      timeout: 20_000,
    });

    await card.getByRole('button', { name: /Forget stored tempos/ }).click();

    await expect(page.locator('.song-badge-tempo-ok')).toHaveCount(0);
    await expect(
      card.getByRole('button', { name: /Find tempos \(7 songs\)/ }),
    ).toBeVisible();
  });
});
