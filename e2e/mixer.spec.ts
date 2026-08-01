import { test, expect, type Page, type Request } from '@playwright/test';

/**
 * Building a new playlist from several existing ones, filtered by tempo.
 *
 * Spotify and Deezer are both stubbed, and the test inspects the actual
 * create/add requests rather than trusting the success message: the whole point
 * of the feature is which URIs end up in the new playlist.
 */

function tabs(page: Page) {
  return page.getByRole('navigation', { name: 'Main' });
}

/** Default plan is 5:15/km at 178 cm: 171 spm, so the window is 167-175. */
interface Track {
  id: string;
  name: string;
  isrc?: string;
  bpm: number;
}

/** Two source playlists that deliberately share one track. */
const ROCK: Track[] = [
  { id: 'r1', name: 'In Window Rock', isrc: 'RK0000000001', bpm: 171 },
  { id: 'r2', name: 'Half Time Rock', isrc: 'RK0000000002', bpm: 86 },
  { id: 'r3', name: 'Too Slow Rock', isrc: 'RK0000000003', bpm: 120 },
  { id: 'shared', name: 'Shared Anthem', isrc: 'SH0000000001', bpm: 174 },
];

const DANCE: Track[] = [
  { id: 'd1', name: 'In Window Dance', isrc: 'DA0000000001', bpm: 168 },
  { id: 'd2', name: 'Way Too Fast', isrc: 'DA0000000002', bpm: 210 },
  { id: 'd3', name: 'No Code Dance', bpm: 170 }, // no ISRC, so unresolvable
  { id: 'shared', name: 'Shared Anthem', isrc: 'SH0000000001', bpm: 174 },
];

const PLAYLISTS = [
  { id: 'rock', name: 'Rock Runs', tracks: ROCK },
  { id: 'dance', name: 'Dance Runs', tracks: DANCE },
  { id: 'unused', name: 'Ballads', tracks: [] },
];

/**
 * Expected matches for 167-175 with half/double on:
 *   In Window Rock 171 (1x), Half Time Rock 86 (x2 = 172),
 *   Shared Anthem 174 (1x, once only), In Window Dance 168 (1x).
 * Rejected: Too Slow Rock 120, Way Too Fast 210, No Code Dance (no ISRC).
 */
const EXPECTED_URIS = [
  'spotify:track:r1',
  'spotify:track:r2',
  'spotify:track:shared',
  'spotify:track:d1',
];

function trackItem(track: Track) {
  return {
    track: {
      id: track.id,
      name: track.name,
      uri: `spotify:track:${track.id}`,
      artists: [{ name: 'Test Artist' }],
      album: { images: [] },
      duration_ms: 200_000,
      ...(track.isrc ? { external_ids: { isrc: track.isrc } } : {}),
    },
  };
}

interface Captured {
  created: { name: string; public: boolean; description?: string } | null;
  addedUris: string[];
}

async function stubAll(page: Page): Promise<Captured> {
  const captured: Captured = { created: null, addedUris: [] };

  await page.addInitScript(() => {
    sessionStorage.setItem('spotify_access_token', 'e2e-token');
    localStorage.setItem('spotify_refresh_token', 'e2e-refresh');
    localStorage.setItem(
      'spotify_token_expires_at',
      String(Date.now() + 3_600_000),
    );
  });

  await page.route('**/api.spotify.com/v1/me/playlists*', (route) => {
    if (route.request().method() === 'POST') {
      captured.created = JSON.parse(route.request().postData() ?? '{}');
      return route.fulfill({
        status: 201,
        json: {
          id: 'new-mix',
          name: captured.created?.name ?? 'Mix',
          external_urls: { spotify: 'https://open.spotify.com/playlist/new-mix' },
        },
      });
    }
    return route.fulfill({
      json: {
        items: PLAYLISTS.map((playlist) => ({
          id: playlist.id,
          name: playlist.name,
          images: [],
          tracks: { total: playlist.tracks.length },
          snapshot_id: `snap-${playlist.id}`,
        })),
        next: null,
      },
    });
  });

  await page.route('**/api.spotify.com/v1/playlists/*/items*', (route) => {
    const request: Request = route.request();

    if (request.method() === 'POST') {
      const body = JSON.parse(request.postData() ?? '{}') as { uris?: string[] };
      captured.addedUris.push(...(body.uris ?? []));
      return route.fulfill({ status: 201, json: { snapshot_id: 'added' } });
    }

    // /v1/playlists/{id}/items -> ['', 'v1', 'playlists', id, 'items']
    const id = new URL(request.url()).pathname.split('/')[3];
    const playlist = PLAYLISTS.find((candidate) => candidate.id === id);
    return route.fulfill({
      json: { items: (playlist?.tracks ?? []).map(trackItem), next: null },
    });
  });

  await page.route('**api.deezer.com/**', (route) => {
    const url = new URL(route.request().url());
    const callback = url.searchParams.get('callback') ?? 'noop';
    const isrc = decodeURIComponent(url.pathname.replace('/track/isrc:', ''));
    const track = [...ROCK, ...DANCE].find((candidate) => candidate.isrc === isrc);
    const payload = track
      ? { bpm: track.bpm }
      : { error: { type: 'DataException', message: 'no data' } };
    return route.fulfill({
      contentType: 'application/javascript',
      body: `${callback}(${JSON.stringify(payload)});`,
    });
  });

  return captured;
}

async function openMixer(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /helsinki half/i }).first().click();
  await expect(page.locator('.topbar')).toContainText(/21\.\d\d km/, {
    timeout: 15_000,
  });
  await tabs(page).getByRole('button', { name: 'Music' }).click();
  await page.getByRole('tab', { name: 'Mix by BPM' }).click();
  await expect(page.getByRole('heading', { name: 'Mix by tempo' })).toBeVisible();
}

async function selectAndScan(page: Page) {
  await page.getByRole('button', { name: /Rock Runs/ }).click();
  await page.getByRole('button', { name: /Dance Runs/ }).click();
  await page.getByRole('button', { name: /Read 2 playlists/ }).click();
  await page.getByRole('button', { name: /Check tempo of \d+ tracks/ }).click();
  // Seven unique tracks, six with an ISRC.
  await expect(page.locator('.mix-stat-value-match')).toHaveText('4', {
    timeout: 20_000,
  });
}

test.describe('Mix by BPM', () => {
  test('defaults the window to the runner’s own cadence', async ({ page }) => {
    await stubAll(page);
    await openMixer(page);

    await expect(page.locator('.mix-range-card')).toContainText('167–175 BPM');
    await expect(page.getByLabel('Slowest (BPM)')).toHaveValue('167');
    await expect(page.getByLabel('Fastest (BPM)')).toHaveValue('175');
  });

  test('de-duplicates a track that is in two source playlists', async ({ page }) => {
    await stubAll(page);
    await openMixer(page);

    await page.getByRole('button', { name: /Rock Runs/ }).click();
    await page.getByRole('button', { name: /Dance Runs/ }).click();
    // 4 + 4 tracks across the two playlists, but "Shared Anthem" is in both.
    await expect(page.locator('.mix-head')).toContainText('8 tracks');

    await page.getByRole('button', { name: /Read 2 playlists/ }).click();
    await expect(page.locator('.mix-stat').first()).toContainText('7');
  });

  test('creates a playlist holding exactly the matching tracks', async ({ page }) => {
    const captured = await stubAll(page);
    await openMixer(page);
    await selectAndScan(page);

    await page.getByRole('button', { name: /Create playlist with 4 songs/ }).click();
    await expect(page.locator('.mix-created')).toContainText('created with 4 songs');

    // The point of the whole feature: the right URIs, once each.
    expect(captured.addedUris).toEqual(EXPECTED_URIS);
    expect(captured.created?.name).toBe('Race mix 167–175 BPM');
    // Private by default, so a generated mix does not land on a profile.
    expect(captured.created?.public).toBe(false);
  });

  test('half-time tracks drop out when the option is turned off', async ({ page }) => {
    await stubAll(page);
    await openMixer(page);
    await selectAndScan(page);

    await page.getByLabel(/Also accept half or double tempo/).uncheck();

    // Half Time Rock at 86 BPM was only in because of the doubling rule.
    await expect(page.locator('.mix-stat-value-match')).toHaveText('3');
    await expect(page.locator('.mix-preview')).not.toContainText('Half Time Rock');
  });

  test('a narrow window that matches nothing says so', async ({ page }) => {
    await stubAll(page);
    await openMixer(page);
    await selectAndScan(page);

    await page.getByLabel('Slowest (BPM)').fill('195');
    await page.getByLabel('Fastest (BPM)').fill('200');

    await expect(page.locator('.mix-stat-value-match')).toHaveText('0');
    await expect(page.locator('.mix-build')).toContainText(
      /Nothing in these playlists lands in 195–200 BPM/,
    );
  });

  test('states the download cost before downloading anything', async ({ page }) => {
    let deezerCalls = 0;
    page.on('request', (request) => {
      if (request.url().includes('api.deezer.com')) deezerCalls += 1;
    });

    await stubAll(page);
    await openMixer(page);
    await page.getByRole('button', { name: /Rock Runs/ }).click();
    await page.getByRole('button', { name: /Read 1 playlist/ }).click();

    await expect(page.locator('.mix-build')).toContainText(/About \d+ MB of preview audio/);
    // Nothing has been fetched yet: the cost is stated first.
    expect(deezerCalls).toBe(0);
  });
});
