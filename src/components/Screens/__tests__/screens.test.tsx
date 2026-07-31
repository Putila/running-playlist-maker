import { describe, it, expect, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import type { ReactNode } from 'react';

// Loaded through Vite's ?raw so the fixture is the real race file and the test
// needs no filesystem access.
import helsinkiHalfGpx from '../../../../public/examplemaps/helsinkihalf2026.gpx?raw';

import { RaceStoreProvider, useRace } from '../../../state/RaceStore.tsx';
import RouteScreen from '../RouteScreen.tsx';
import PaceScreen from '../PaceScreen.tsx';
import MusicScreen from '../MusicScreen.tsx';
import FuelScreen from '../FuelScreen.tsx';
import PlanScreen from '../PlanScreen.tsx';
import type { Song } from '../../../types/index.ts';

function song(id: string, name: string, durationMs: number): Song {
  return {
    id,
    name,
    artist: `Artist ${id}`,
    albumArt: '',
    durationMs,
    uri: `spotify:track:${id}`,
  };
}

/** Twenty four-minute tracks: enough to cover most of a half marathon. */
const SONGS: Song[] = Array.from({ length: 20 }, (_, index) =>
  song(`t${index}`, `Song ${index + 1}`, 4 * 60 * 1000),
);

/**
 * Drives the store from inside the provider, so each screen is exercised against
 * the same state a real user would have: a parsed route and an imported playlist.
 */
function Primer() {
  const { loadGpxContent, hasRoute, selectPlaylist, songs } = useRace();
  if (!hasRoute) {
    loadGpxContent(helsinkiHalfGpx, 'Helsinki Half');
  } else if (songs.length === 0) {
    selectPlaylist(SONGS, 'playlist-1', 'Race mix');
  }
  return null;
}

async function renderWithRoute(screen: ReactNode) {
  const view = render(
    <RaceStoreProvider>
      <Primer />
      {screen}
    </RaceStoreProvider>,
  );
  // Let the GPX parse and the playlist land before asserting.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  return view;
}

function textOf(container: HTMLElement): string {
  return (container.textContent ?? '').replace(/\s+/g, ' ');
}

/**
 * Put a live-looking Spotify session in storage. MusicScreen correctly refuses
 * to show a playlist without one, so the coverage meter is only reachable from
 * an authenticated state.
 */
function signIn() {
  sessionStorage.setItem('spotify_access_token', 'test-access-token');
  localStorage.setItem('spotify_refresh_token', 'test-refresh-token');
  localStorage.setItem(
    'spotify_token_expires_at',
    String(Date.now() + 60 * 60 * 1000),
  );
}

describe('screens render with a real route and playlist', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('RouteScreen shows the route stats and the aid stations', async () => {
    const { container } = await renderWithRoute(<RouteScreen />);
    const text = textOf(container);
    // The GPS trace of the 2026 Helsinki Half measures a little over 21 km.
    expect(text).toMatch(/21\.\d\d km/);
    expect(text).toContain('Dexal Drinking Station');
  });

  it('PaceScreen turns the default target into matching splits', async () => {
    const { container } = await renderWithRoute(<PaceScreen />);
    const text = textOf(container);
    // The store's default target is 1:52:30.
    expect(text).toContain('1:52:30');
    // 6750 s over 21.42 km is 5:15/km; assert the shape rather than the digits.
    expect(text).toMatch(/5:\d\d\/km/);
  });

  it('MusicScreen asks for a Spotify account before showing anything else', async () => {
    const { container } = await renderWithRoute(<MusicScreen />);
    const text = textOf(container);
    expect(text).toContain('Connect Spotify');
    // Attribution is required by the Spotify Developer Terms on every view.
    expect(text).toContain('Spotify');
  });

  it('MusicScreen reports how much of the race the playlist covers', async () => {
    signIn();
    const { container } = await renderWithRoute(<MusicScreen />);
    const text = textOf(container);
    expect(text).toContain('Race mix');
    // 20 tracks x 4 min = 1:20:00 against a ~1:52 race, so it must fall short.
    expect(text.toLowerCase()).toContain('cover');
    expect(text).toMatch(/1:20:00/);
  });

  it('FuelScreen schedules gels onto the named drinking stations', async () => {
    const { container } = await renderWithRoute(<FuelScreen />);
    const text = textOf(container);
    expect(text).toMatch(/g\/h/);
    expect(text).toMatch(/ml\/h/);
    // The payoff: a gel pinned to the station that hands out gels.
    expect(text).toContain('Dexal Drinking Station');
    // The disclaimer is never optional.
    expect(text.toLowerCase()).toContain('general sports-nutrition guidance');
  });

  it('PlanScreen merges fuel, stations and songs into one timeline', async () => {
    const { container } = await renderWithRoute(<PlanScreen />);
    const text = textOf(container);
    expect(text).toContain('Helsinki Half Marathon');
    expect(text).toContain('1:52:30');
    // A song title proves the music track was merged into the timeline.
    expect(text).toMatch(/Song \d+/);
  });
});
