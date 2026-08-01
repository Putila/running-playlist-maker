import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  fetchUserPlaylists,
  fetchPlaylistTracks,
  reorderPlaylistOnSpotify,
  searchTracks,
  refreshAccessToken,
  saveTokens,
  loadStoredTokens,
  clearStoredTokens,
  isAccessTokenExpiring,
  SpotifyApiError,
  TOKEN_REFRESH_MARGIN_MS,
} from '../spotify.ts';

// ---------------------------------------------------------------------------
// Mock fetch globally
// ---------------------------------------------------------------------------

const originalFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = vi.fn();
  sessionStorage.clear();
  localStorage.clear();
  vi.stubEnv('VITE_SPOTIFY_CLIENT_ID', 'test-client-id');
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function mockFetchResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as Response;
}

/**
 * A 429 response. `retryAfter` is the raw header value; omit it to simulate
 * Spotify responding without the header.
 */
function mockRateLimited(retryAfter?: string) {
  const headers = new Headers();
  if (retryAfter !== undefined) headers.set('Retry-After', retryAfter);

  return {
    ok: false,
    status: 429,
    headers,
    json: () => Promise.resolve({}),
    text: () => Promise.resolve('{}'),
  } as unknown as Response;
}

// ---------------------------------------------------------------------------
// fetchUserPlaylists
// ---------------------------------------------------------------------------

describe('fetchUserPlaylists', () => {
  it('maps response items to SpotifyPlaylist objects', async () => {
    const mockResponse = {
      items: [
        {
          id: 'pl1',
          name: 'Running Mix',
          images: [{ url: 'https://img.example.com/1.jpg' }],
          tracks: { total: 25 },
          snapshot_id: 'snap1',
        },
        {
          id: 'pl2',
          name: 'Chill Vibes',
          images: [{ url: 'https://img.example.com/2.jpg' }],
          tracks: { total: 42 },
          snapshot_id: 'snap2',
        },
      ],
      next: null,
    };

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse(mockResponse),
    );

    const playlists = await fetchUserPlaylists('test-token');

    expect(playlists).toHaveLength(2);
    expect(playlists[0]).toEqual({
      id: 'pl1',
      name: 'Running Mix',
      imageUrl: 'https://img.example.com/1.jpg',
      trackCount: 25,
      snapshotId: 'snap1',
    });
    expect(playlists[1]).toEqual({
      id: 'pl2',
      name: 'Chill Vibes',
      imageUrl: 'https://img.example.com/2.jpg',
      trackCount: 42,
      snapshotId: 'snap2',
    });
  });

  it('sends the correct Authorization header', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ items: [], next: null }),
    );

    await fetchUserPlaylists('my-token-123');

    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: { Authorization: 'Bearer my-token-123' },
      }),
    );
  });

  it('handles playlists with no images', async () => {
    const mockResponse = {
      items: [
        {
          id: 'pl3',
          name: 'No Image Playlist',
          images: [],
          tracks: { total: 10 },
          snapshot_id: 'snap3',
        },
      ],
      next: null,
    };

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse(mockResponse),
    );

    const playlists = await fetchUserPlaylists('test-token');

    expect(playlists[0].imageUrl).toBe('');
  });

  it('handles pagination by following next URLs', async () => {
    const page1 = {
      items: [
        {
          id: 'pl1',
          name: 'First',
          images: [],
          tracks: { total: 5 },
          snapshot_id: 'snap-a',
        },
      ],
      next: 'https://api.spotify.com/v1/me/playlists?limit=50&offset=50',
    };

    const page2 = {
      items: [
        {
          id: 'pl2',
          name: 'Second',
          images: [],
          tracks: { total: 10 },
          snapshot_id: 'snap-b',
        },
      ],
      next: null,
    };

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(mockFetchResponse(page1))
      .mockResolvedValueOnce(mockFetchResponse(page2));

    const playlists = await fetchUserPlaylists('test-token');

    expect(playlists).toHaveLength(2);
    expect(playlists[0].id).toBe('pl1');
    expect(playlists[1].id).toBe('pl2');
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it('throws on non-OK response', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({}, false, 401),
    );

    await expect(fetchUserPlaylists('bad-token')).rejects.toThrow(
      'Failed to fetch playlists (401)',
    );
  });
});

// ---------------------------------------------------------------------------
// fetchPlaylistTracks
// ---------------------------------------------------------------------------

describe('fetchPlaylistTracks', () => {
  it('captures the ISRC when the track object carries one', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({
        items: [
          {
            track: {
              id: 't1',
              name: 'Sandstorm',
              uri: 'spotify:track:t1',
              artists: [{ name: 'Darude' }],
              album: { images: [] },
              duration_ms: 225_000,
              external_ids: { isrc: 'FIFIN0000001' },
            },
          },
          {
            // No external_ids at all: the field is optional on purpose.
            track: {
              id: 't2',
              name: 'Unknown Origin',
              uri: 'spotify:track:t2',
              artists: [{ name: 'Nobody' }],
              album: { images: [] },
              duration_ms: 180_000,
            },
          },
        ],
        next: null,
      }),
    );

    const songs = await fetchPlaylistTracks('test-token', 'playlist-id');

    expect(songs[0].isrc).toBe('FIFIN0000001');
    expect(songs[1].isrc).toBeUndefined();
  });

  it('maps response items to Song objects', async () => {
    const mockResponse = {
      items: [
        {
          track: {
            id: 't1',
            name: 'Run Boy Run',
            uri: 'spotify:track:t1',
            artists: [{ name: 'Woodkid' }],
            album: { images: [{ url: 'https://img.example.com/album1.jpg' }] },
            duration_ms: 215_000,
          },
        },
        {
          track: {
            id: 't2',
            name: 'Eye of the Tiger',
            uri: 'spotify:track:t2',
            artists: [{ name: 'Survivor' }],
            album: { images: [{ url: 'https://img.example.com/album2.jpg' }] },
            duration_ms: 245_000,
          },
        },
      ],
      next: null,
    };

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse(mockResponse),
    );

    const songs = await fetchPlaylistTracks('test-token', 'playlist-id');

    expect(songs).toHaveLength(2);
    expect(songs[0]).toEqual({
      id: 't1',
      name: 'Run Boy Run',
      artist: 'Woodkid',
      albumArt: 'https://img.example.com/album1.jpg',
      durationMs: 215_000,
      uri: 'spotify:track:t1',
    });
    expect(songs[1]).toEqual({
      id: 't2',
      name: 'Eye of the Tiger',
      artist: 'Survivor',
      albumArt: 'https://img.example.com/album2.jpg',
      durationMs: 245_000,
      uri: 'spotify:track:t2',
    });
  });

  it('joins multiple artists with commas', async () => {
    const mockResponse = {
      items: [
        {
          track: {
            id: 't3',
            name: 'Collab Song',
            uri: 'spotify:track:t3',
            artists: [{ name: 'Artist A' }, { name: 'Artist B' }],
            album: { images: [] },
            duration_ms: 200_000,
          },
        },
      ],
      next: null,
    };

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse(mockResponse),
    );

    const songs = await fetchPlaylistTracks('test-token', 'playlist-id');

    expect(songs[0].artist).toBe('Artist A, Artist B');
  });

  it('skips null tracks (deleted tracks)', async () => {
    const mockResponse = {
      items: [
        {
          track: {
            id: 't1',
            name: 'Good Song',
            uri: 'spotify:track:t1',
            artists: [{ name: 'Artist' }],
            album: { images: [] },
            duration_ms: 180_000,
          },
        },
        { track: null }, // deleted track
        {
          track: {
            id: 't2',
            name: 'Another Song',
            uri: 'spotify:track:t2',
            artists: [{ name: 'Other' }],
            album: { images: [] },
            duration_ms: 200_000,
          },
        },
      ],
      next: null,
    };

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse(mockResponse),
    );

    const songs = await fetchPlaylistTracks('test-token', 'playlist-id');

    expect(songs).toHaveLength(2);
    expect(songs[0].id).toBe('t1');
    expect(songs[1].id).toBe('t2');
  });

  it('handles tracks with no album images', async () => {
    const mockResponse = {
      items: [
        {
          track: {
            id: 't4',
            name: 'No Art',
            uri: 'spotify:track:t4',
            artists: [{ name: 'Nobody' }],
            album: { images: [] },
            duration_ms: 150_000,
          },
        },
      ],
      next: null,
    };

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse(mockResponse),
    );

    const songs = await fetchPlaylistTracks('test-token', 'playlist-id');

    expect(songs[0].albumArt).toBe('');
  });

  it('handles pagination by following next URLs', async () => {
    const page1 = {
      items: [
        {
          track: {
            id: 't1',
            name: 'Song One',
            uri: 'spotify:track:t1',
            artists: [{ name: 'A' }],
            album: { images: [] },
            duration_ms: 100_000,
          },
        },
      ],
      next: 'https://api.spotify.com/v1/playlists/abc/items?limit=100&offset=100',
    };

    const page2 = {
      items: [
        {
          track: {
            id: 't2',
            name: 'Song Two',
            uri: 'spotify:track:t2',
            artists: [{ name: 'B' }],
            album: { images: [] },
            duration_ms: 200_000,
          },
        },
      ],
      next: null,
    };

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(mockFetchResponse(page1))
      .mockResolvedValueOnce(mockFetchResponse(page2));

    const songs = await fetchPlaylistTracks('test-token', 'playlist-id');

    expect(songs).toHaveLength(2);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it('throws on non-OK response', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({}, false, 403),
    );

    await expect(
      fetchPlaylistTracks('bad-token', 'playlist-id'),
    ).rejects.toThrow('Failed to fetch playlist tracks (403)');
  });

  it('constructs the correct URL with the playlist ID', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ items: [], next: null }),
    );

    await fetchPlaylistTracks('test-token', 'my-playlist-123');

    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://api.spotify.com/v1/playlists/my-playlist-123/items?limit=100',
      expect.objectContaining({
        headers: { Authorization: 'Bearer test-token' },
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// reorderPlaylistOnSpotify
// ---------------------------------------------------------------------------

describe('reorderPlaylistOnSpotify', () => {
  it('sends PUT request with correct URI and body', async () => {
    const uris = [
      'spotify:track:aaa',
      'spotify:track:bbb',
      'spotify:track:ccc',
    ];

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ snapshot_id: 'new-snap-123' }),
    );

    const snapshotId = await reorderPlaylistOnSpotify(
      'test-token',
      'playlist-xyz',
      uris,
    );

    expect(snapshotId).toBe('new-snap-123');
    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://api.spotify.com/v1/playlists/playlist-xyz/items',
      {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer test-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ uris }),
      },
    );
  });

  it('throws on non-OK response', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({}, false, 403),
    );

    await expect(
      reorderPlaylistOnSpotify('bad-token', 'playlist-id', []),
    ).rejects.toThrow('Failed to reorder playlist tracks (403)');
  });

  it('handles empty URI array', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ snapshot_id: 'empty-snap' }),
    );

    const snapshotId = await reorderPlaylistOnSpotify(
      'test-token',
      'playlist-id',
      [],
    );

    expect(snapshotId).toBe('empty-snap');
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: JSON.stringify({ uris: [] }),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// searchTracks
// ---------------------------------------------------------------------------

describe('searchTracks', () => {
  it('captures the ISRC from search results too', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({
        tracks: {
          items: [
            {
              id: 's1',
              name: 'Titanium',
              uri: 'spotify:track:s1',
              artists: [{ name: 'David Guetta' }],
              album: { images: [] },
              duration_ms: 245_000,
              external_ids: { isrc: 'GBUM71107485' },
            },
          ],
        },
      }),
    );

    const songs = await searchTracks('test-token', 'titanium');
    expect(songs[0].isrc).toBe('GBUM71107485');
  });

  it('sends correct query parameters and maps results', async () => {
    const mockResponse = {
      tracks: {
        items: [
          {
            id: 's1',
            name: 'Running Song',
            uri: 'spotify:track:s1',
            artists: [{ name: 'Runner' }],
            album: { images: [{ url: 'https://img.example.com/s1.jpg' }] },
            duration_ms: 200_000,
          },
          {
            id: 's2',
            name: 'Marathon Beat',
            uri: 'spotify:track:s2',
            artists: [{ name: 'DJ Run' }, { name: 'MC Sprint' }],
            album: { images: [{ url: 'https://img.example.com/s2.jpg' }] },
            duration_ms: 180_000,
          },
        ],
      },
    };

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse(mockResponse),
    );

    const songs = await searchTracks('test-token', 'running');

    expect(songs).toHaveLength(2);
    expect(songs[0]).toEqual({
      id: 's1',
      name: 'Running Song',
      artist: 'Runner',
      albumArt: 'https://img.example.com/s1.jpg',
      durationMs: 200_000,
      uri: 'spotify:track:s1',
    });
    expect(songs[1]).toEqual({
      id: 's2',
      name: 'Marathon Beat',
      artist: 'DJ Run, MC Sprint',
      albumArt: 'https://img.example.com/s2.jpg',
      durationMs: 180_000,
      uri: 'spotify:track:s2',
    });

    // Verify the URL includes properly encoded query
    const calledUrl = vi.mocked(globalThis.fetch).mock.calls[0][0] as string;
    expect(calledUrl).toContain('q=running');
    expect(calledUrl).toContain('type=track');
    expect(calledUrl).toContain('limit=20');
  });

  it('encodes special characters in query', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ tracks: { items: [] } }),
    );

    await searchTracks('test-token', 'rock & roll');

    const calledUrl = vi.mocked(globalThis.fetch).mock.calls[0][0] as string;
    // URLSearchParams encodes & as %26 and space as +
    expect(calledUrl).toContain('q=rock');
    expect(calledUrl).not.toContain('q=rock & roll');
  });

  it('returns empty array when no results', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ tracks: { items: [] } }),
    );

    const songs = await searchTracks('test-token', 'xyznonexistent');

    expect(songs).toEqual([]);
  });

  it('uses custom limit when provided', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ tracks: { items: [] } }),
    );

    await searchTracks('test-token', 'test', 5);

    const calledUrl = vi.mocked(globalThis.fetch).mock.calls[0][0] as string;
    expect(calledUrl).toContain('limit=5');
  });

  it('throws on non-OK response', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({}, false, 401),
    );

    await expect(
      searchTracks('bad-token', 'test'),
    ).rejects.toThrow('Failed to search tracks (401)');
  });
});

// ---------------------------------------------------------------------------
// refreshAccessToken
// ---------------------------------------------------------------------------

describe('refreshAccessToken', () => {
  it('exchanges a refresh token for a new access token', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({
        access_token: 'new-access',
        refresh_token: 'new-refresh',
        expires_in: 3600,
        scope: 'playlist-read-private',
      }),
    );

    const tokens = await refreshAccessToken('old-refresh', 1_000_000);

    expect(tokens).toEqual({
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      expiresAt: 1_000_000 + 3_600_000,
    });
  });

  it('posts grant_type=refresh_token with the client id and no secret', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ access_token: 'a', expires_in: 3600 }),
    );

    await refreshAccessToken('the-refresh-token', 0);

    const [url, init] = vi.mocked(globalThis.fetch).mock.calls[0] as [
      string,
      RequestInit,
    ];

    expect(url).toBe('https://accounts.spotify.com/api/token');
    expect(init.method).toBe('POST');

    const body = init.body as URLSearchParams;
    expect(body.get('grant_type')).toBe('refresh_token');
    expect(body.get('refresh_token')).toBe('the-refresh-token');
    expect(body.get('client_id')).toBe('test-client-id');
    // PKCE: there must never be a client secret in the browser.
    expect(body.get('client_secret')).toBeNull();
  });

  it('keeps the old refresh token when the response omits a new one', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ access_token: 'rotated-access', expires_in: 1800 }),
    );

    const tokens = await refreshAccessToken('still-valid-refresh', 500_000);

    expect(tokens.refreshToken).toBe('still-valid-refresh');
    expect(tokens.accessToken).toBe('rotated-access');
    expect(tokens.expiresAt).toBe(500_000 + 1_800_000);
  });

  it('defaults to a one hour lifetime when expires_in is absent', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ access_token: 'a' }),
    );

    const tokens = await refreshAccessToken('r', 0);

    expect(tokens.expiresAt).toBe(3_600_000);
  });

  it('persists the refreshed tokens across sessionStorage and localStorage', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({
        access_token: 'persisted-access',
        refresh_token: 'persisted-refresh',
        expires_in: 3600,
      }),
    );

    await refreshAccessToken('old', 2_000_000);

    expect(sessionStorage.getItem('spotify_access_token')).toBe(
      'persisted-access',
    );
    expect(localStorage.getItem('spotify_refresh_token')).toBe(
      'persisted-refresh',
    );
    expect(localStorage.getItem('spotify_token_expires_at')).toBe(
      String(2_000_000 + 3_600_000),
    );
  });

  it('throws with the error_description when the refresh is rejected', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse(
        { error: 'invalid_grant', error_description: 'Refresh token revoked' },
        false,
        400,
      ),
    );

    await expect(refreshAccessToken('dead-token', 0)).rejects.toThrow(
      'Spotify token refresh failed (400): Refresh token revoked',
    );
  });

  it('does not persist anything when the refresh fails', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({ error: 'invalid_grant' }, false, 400),
    );

    await expect(refreshAccessToken('dead-token', 0)).rejects.toThrow();

    expect(sessionStorage.getItem('spotify_access_token')).toBeNull();
    expect(localStorage.getItem('spotify_refresh_token')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Token storage
// ---------------------------------------------------------------------------

describe('token storage', () => {
  it('round-trips a token set', () => {
    saveTokens({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: 12_345,
    });

    expect(loadStoredTokens()).toEqual({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: 12_345,
    });
  });

  it('keeps the access token in sessionStorage and the rest in localStorage', () => {
    saveTokens({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: 999,
    });

    expect(sessionStorage.getItem('spotify_access_token')).toBe('access-1');
    expect(localStorage.getItem('spotify_access_token')).toBeNull();
    expect(localStorage.getItem('spotify_refresh_token')).toBe('refresh-1');
    expect(sessionStorage.getItem('spotify_refresh_token')).toBeNull();
  });

  it('returns null when nothing is stored', () => {
    expect(loadStoredTokens()).toBeNull();
  });

  it('survives sessionStorage being cleared, reporting an empty access token', () => {
    saveTokens({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: 12_345,
    });

    // Simulate the phone closing the tab: sessionStorage is gone.
    sessionStorage.clear();

    expect(loadStoredTokens()).toEqual({
      accessToken: '',
      refreshToken: 'refresh-1',
      expiresAt: 12_345,
    });
  });

  it('falls back to expiry 0 when the stored expiry is missing or unparsable', () => {
    sessionStorage.setItem('spotify_access_token', 'access-1');

    expect(loadStoredTokens()?.expiresAt).toBe(0);

    localStorage.setItem('spotify_token_expires_at', 'not-a-number');

    expect(loadStoredTokens()?.expiresAt).toBe(0);
  });

  it('preserves an existing refresh token when saving a set without one', () => {
    saveTokens({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: 1,
    });
    saveTokens({ accessToken: 'access-2', refreshToken: null, expiresAt: 2 });

    expect(loadStoredTokens()).toEqual({
      accessToken: 'access-2',
      refreshToken: 'refresh-1',
      expiresAt: 2,
    });
  });

  it('clears every key including the PKCE verifier', () => {
    saveTokens({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: 12_345,
    });
    sessionStorage.setItem('spotify_code_verifier', 'verifier');

    clearStoredTokens();

    expect(loadStoredTokens()).toBeNull();
    expect(sessionStorage.getItem('spotify_code_verifier')).toBeNull();
    expect(localStorage.getItem('spotify_token_expires_at')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// isAccessTokenExpiring
// ---------------------------------------------------------------------------

describe('isAccessTokenExpiring', () => {
  const tokens = (accessToken: string, expiresAt: number) => ({
    accessToken,
    refreshToken: 'r',
    expiresAt,
  });

  it('is false for a token with plenty of life left', () => {
    expect(isAccessTokenExpiring(tokens('a', 1_000_000), 0)).toBe(false);
  });

  it('is true exactly at the 60 second margin', () => {
    expect(
      isAccessTokenExpiring(tokens('a', TOKEN_REFRESH_MARGIN_MS), 0),
    ).toBe(true);
  });

  it('is false one millisecond outside the margin', () => {
    expect(
      isAccessTokenExpiring(tokens('a', TOKEN_REFRESH_MARGIN_MS + 1), 0),
    ).toBe(false);
  });

  it('is true for an already expired token', () => {
    expect(isAccessTokenExpiring(tokens('a', 1_000), 5_000)).toBe(true);
  });

  it('is true when the access token is missing', () => {
    expect(isAccessTokenExpiring(tokens('', 1_000_000), 0)).toBe(true);
  });

  it('honours a custom margin', () => {
    expect(isAccessTokenExpiring(tokens('a', 10_000), 0, 5_000)).toBe(false);
    expect(isAccessTokenExpiring(tokens('a', 10_000), 0, 15_000)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Rate limiting (HTTP 429)
// ---------------------------------------------------------------------------

describe('rate limiting', () => {
  it('honours the Retry-After header and retries after that many seconds', async () => {
    vi.useFakeTimers();

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(mockRateLimited('2'))
      .mockResolvedValueOnce(mockFetchResponse({ items: [], next: null }));

    const promise = fetchUserPlaylists('test-token');

    await vi.advanceTimersByTimeAsync(0);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    // Must not retry in a tight loop: nothing before the header's 2 seconds.
    await vi.advanceTimersByTimeAsync(1_900);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(200);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);

    await expect(promise).resolves.toEqual([]);
  });

  it('uses exponential backoff when Retry-After is absent', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(mockRateLimited())
      .mockResolvedValueOnce(mockRateLimited())
      .mockResolvedValueOnce(mockFetchResponse({ tracks: { items: [] } }));

    const promise = searchTracks('test-token', 'hype');

    await vi.advanceTimersByTimeAsync(0);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    // First backoff is the 500 ms base, not an immediate retry.
    await vi.advanceTimersByTimeAsync(400);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);

    // Second backoff doubles to 1000 ms.
    await vi.advanceTimersByTimeAsync(900);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(100);
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);

    await expect(promise).resolves.toEqual([]);
  });

  it('adds jitter on top of the exponential delay', async () => {
    vi.useFakeTimers();
    // Full jitter adds a whole base delay: 500 + 499 = 999 ms.
    vi.spyOn(Math, 'random').mockReturnValue(0.999);

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(mockRateLimited())
      .mockResolvedValueOnce(mockFetchResponse({ items: [], next: null }));

    const promise = fetchUserPlaylists('test-token');

    await vi.advanceTimersByTimeAsync(500);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(499);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);

    await expect(promise).resolves.toEqual([]);
  });

  it('gives up after 3 retries and throws a 429 SpotifyApiError', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);

    vi.mocked(globalThis.fetch).mockResolvedValue(mockRateLimited('1'));

    const promise = fetchUserPlaylists('test-token');
    const assertion = expect(promise).rejects.toThrow(
      'Failed to fetch playlists (429)',
    );

    await vi.advanceTimersByTimeAsync(60_000);
    await assertion;

    // Initial attempt plus exactly 3 retries.
    expect(globalThis.fetch).toHaveBeenCalledTimes(4);
  });

  it('exposes retryAfter on the error thrown once retries are exhausted', async () => {
    vi.useFakeTimers();

    vi.mocked(globalThis.fetch).mockResolvedValue(mockRateLimited('7'));

    const promise = reorderPlaylistOnSpotify('t', 'pl', []);
    const assertion = promise.catch((err: unknown) => err);

    await vi.advanceTimersByTimeAsync(60_000);
    const err = await assertion;

    expect(err).toBeInstanceOf(SpotifyApiError);
    expect((err as SpotifyApiError).status).toBe(429);
    expect((err as SpotifyApiError).retryAfter).toBe(7);
    expect((err as SpotifyApiError).isAuthError).toBe(false);
  });

  it('ignores an unusable Retry-After value and falls back to backoff', async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(mockRateLimited('soon'))
      .mockResolvedValueOnce(mockFetchResponse({ items: [], next: null }));

    const promise = fetchUserPlaylists('test-token');

    await vi.advanceTimersByTimeAsync(499);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);

    await expect(promise).resolves.toEqual([]);
  });

  it('never retries instantly, even when Retry-After is 0', async () => {
    vi.useFakeTimers();

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(mockRateLimited('0'))
      .mockResolvedValueOnce(mockFetchResponse({ items: [], next: null }));

    const promise = fetchUserPlaylists('test-token');

    await vi.advanceTimersByTimeAsync(0);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(100);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);

    await expect(promise).resolves.toEqual([]);
  });

  it('retries a 429 hit midway through pagination', async () => {
    vi.useFakeTimers();

    const page1 = {
      items: [
        {
          id: 'pl1',
          name: 'First',
          images: [],
          tracks: { total: 1 },
          snapshot_id: 's1',
        },
      ],
      next: 'https://api.spotify.com/v1/me/playlists?limit=50&offset=50',
    };

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(mockFetchResponse(page1))
      .mockResolvedValueOnce(mockRateLimited('1'))
      .mockResolvedValueOnce(
        mockFetchResponse({
          items: [
            {
              id: 'pl2',
              name: 'Second',
              images: [],
              tracks: { total: 2 },
              snapshot_id: 's2',
            },
          ],
          next: null,
        }),
      );

    const promise = fetchUserPlaylists('test-token');

    await vi.advanceTimersByTimeAsync(2_000);

    const playlists = await promise;
    expect(playlists.map((p) => p.id)).toEqual(['pl1', 'pl2']);
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
  });

  it('does not retry non-429 failures', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      mockFetchResponse({}, false, 500),
    );

    await expect(fetchUserPlaylists('test-token')).rejects.toThrow(
      'Failed to fetch playlists (500)',
    );

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Error mapping
// ---------------------------------------------------------------------------

describe('error mapping', () => {
  it('marks 401 as an auth error so callers can re-authenticate', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({}, false, 401),
    );

    const err = await fetchUserPlaylists('stale-token').catch(
      (e: unknown) => e,
    );

    expect(err).toBeInstanceOf(SpotifyApiError);
    expect((err as SpotifyApiError).status).toBe(401);
    expect((err as SpotifyApiError).isAuthError).toBe(true);
    expect((err as SpotifyApiError).retryAfter).toBeUndefined();
  });

  it('does not mark 403 as an auth error', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({}, false, 403),
    );

    const err = await fetchPlaylistTracks('t', 'pl').catch((e: unknown) => e);

    expect((err as SpotifyApiError).isAuthError).toBe(false);
    expect((err as SpotifyApiError).status).toBe(403);
  });

  it('includes the message from the Spotify error body', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse(
        { error: { status: 403, message: 'Insufficient client scope' } },
        false,
        403,
      ),
    );

    await expect(
      reorderPlaylistOnSpotify('t', 'pl', ['spotify:track:a']),
    ).rejects.toThrow(
      'Failed to reorder playlist tracks (403): Insufficient client scope',
    );
  });

  it('falls back to a user-facing message when the body has none', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({}, false, 404),
    );

    await expect(fetchPlaylistTracks('t', 'gone')).rejects.toThrow(
      'Failed to fetch playlist tracks (404): Spotify could not find that item. It may have been deleted.',
    );
  });

  it('surfaces a helpful message for 5xx responses', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({}, false, 503),
    );

    await expect(searchTracks('t', 'anything')).rejects.toThrow(
      'Failed to search tracks (503): Spotify is having trouble right now. Please try again shortly.',
    );
  });

  it('survives an error body that is not JSON', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: () => Promise.reject(new Error('Unexpected token < in JSON')),
      text: () => Promise.resolve('<html>Bad Gateway</html>'),
    } as unknown as Response);

    await expect(fetchUserPlaylists('t')).rejects.toThrow(
      'Failed to fetch playlists (502)',
    );
  });

  it('reports the 401 message for an expired session', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      mockFetchResponse({}, false, 401),
    );

    await expect(searchTracks('t', 'q')).rejects.toThrow(
      'Failed to search tracks (401): Your Spotify session has expired. Please log in again.',
    );
  });
});
