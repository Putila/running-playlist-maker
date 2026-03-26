import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchUserPlaylists, fetchPlaylistTracks } from '../spotify.ts';

// ---------------------------------------------------------------------------
// Mock fetch globally
// ---------------------------------------------------------------------------

const originalFetch = globalThis.fetch;

beforeEach(() => {
  globalThis.fetch = vi.fn();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockFetchResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as Response;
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
        },
        {
          id: 'pl2',
          name: 'Chill Vibes',
          images: [{ url: 'https://img.example.com/2.jpg' }],
          tracks: { total: 42 },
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
    });
    expect(playlists[1]).toEqual({
      id: 'pl2',
      name: 'Chill Vibes',
      imageUrl: 'https://img.example.com/2.jpg',
      trackCount: 42,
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
  it('maps response items to Song objects', async () => {
    const mockResponse = {
      items: [
        {
          track: {
            id: 't1',
            name: 'Run Boy Run',
            artists: [{ name: 'Woodkid' }],
            album: { images: [{ url: 'https://img.example.com/album1.jpg' }] },
            duration_ms: 215_000,
          },
        },
        {
          track: {
            id: 't2',
            name: 'Eye of the Tiger',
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
    });
    expect(songs[1]).toEqual({
      id: 't2',
      name: 'Eye of the Tiger',
      artist: 'Survivor',
      albumArt: 'https://img.example.com/album2.jpg',
      durationMs: 245_000,
    });
  });

  it('joins multiple artists with commas', async () => {
    const mockResponse = {
      items: [
        {
          track: {
            id: 't3',
            name: 'Collab Song',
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
            artists: [{ name: 'A' }],
            album: { images: [] },
            duration_ms: 100_000,
          },
        },
      ],
      next: 'https://api.spotify.com/v1/playlists/abc/tracks?limit=100&offset=100',
    };

    const page2 = {
      items: [
        {
          track: {
            id: 't2',
            name: 'Song Two',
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
      'https://api.spotify.com/v1/playlists/my-playlist-123/tracks?limit=100',
      expect.objectContaining({
        headers: { Authorization: 'Bearer test-token' },
      }),
    );
  });
});
