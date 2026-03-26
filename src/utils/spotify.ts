import type { Song, SpotifyPlaylist } from '../types/index.ts';

// ---------------------------------------------------------------------------
// PKCE helpers
// ---------------------------------------------------------------------------

/**
 * Generate a cryptographically random code_verifier string.
 * 96 random bytes -> 128 base64url characters.
 */
function generateCodeVerifier(): string {
  const array = new Uint8Array(96);
  crypto.getRandomValues(array);
  return base64UrlEncode(array);
}

/**
 * Derive the PKCE code_challenge from a code_verifier by SHA-256 hashing it
 * and base64url-encoding the result.
 */
async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

/**
 * Base64url-encode a Uint8Array (no padding, URL-safe alphabet).
 */
function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

// ---------------------------------------------------------------------------
// Auth flow
// ---------------------------------------------------------------------------

const SCOPES = 'playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private';

/**
 * Build the Spotify authorization URL using the PKCE flow (S256).
 *
 * Generates a code_verifier / code_challenge pair and stores the verifier in
 * sessionStorage so it can be retrieved during the callback.
 *
 * Uses `import.meta.env.VITE_SPOTIFY_CLIENT_ID` and
 * `import.meta.env.VITE_SPOTIFY_REDIRECT_URI` for configuration.
 */
export async function getSpotifyAuthUrl(): Promise<string> {
  const clientId = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string;
  const redirectUri = import.meta.env.VITE_SPOTIFY_REDIRECT_URI as string;

  const codeVerifier = generateCodeVerifier();
  sessionStorage.setItem('spotify_code_verifier', codeVerifier);

  const codeChallenge = await generateCodeChallenge(codeVerifier);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES,
    redirect_uri: redirectUri,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
  });

  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

/**
 * Exchange an authorization code for an access token using PKCE.
 *
 * Reads the code_verifier from sessionStorage (stored during auth URL creation).
 * Stores the resulting access token in sessionStorage and returns it.
 */
export async function handleSpotifyCallback(code: string): Promise<string> {
  const clientId = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string;
  const redirectUri = import.meta.env.VITE_SPOTIFY_REDIRECT_URI as string;
  const codeVerifier = sessionStorage.getItem('spotify_code_verifier');

  if (!codeVerifier) {
    throw new Error(
      'No code_verifier found in sessionStorage. Did you initiate the auth flow?',
    );
  }

  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      code_verifier: codeVerifier,
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `Spotify token exchange failed (${response.status}): ${errorBody}`,
    );
  }

  const data = (await response.json()) as { access_token: string };
  const token = data.access_token;

  sessionStorage.setItem('spotify_access_token', token);
  sessionStorage.removeItem('spotify_code_verifier');

  return token;
}

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

interface SpotifyPlaylistsResponse {
  items: {
    id: string;
    name: string;
    images: { url: string }[];
    tracks: { total: number };
    snapshot_id: string;
  }[];
  next: string | null;
}

interface SpotifyTrackItem {
  track: {
    id: string;
    name: string;
    uri: string;
    artists: { name: string }[];
    album: { images: { url: string }[] };
    duration_ms: number;
  } | null;
}

interface SpotifyTracksResponse {
  items: SpotifyTrackItem[];
  next: string | null;
}

/**
 * Fetch all of the current user's playlists from Spotify.
 * Handles pagination automatically.
 */
export async function fetchUserPlaylists(
  token: string,
): Promise<SpotifyPlaylist[]> {
  const playlists: SpotifyPlaylist[] = [];
  let url: string | null =
    'https://api.spotify.com/v1/me/playlists?limit=50';

  while (url) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch playlists (${response.status})`);
    }

    const data = (await response.json()) as SpotifyPlaylistsResponse;

    for (const item of data.items) {
      playlists.push({
        id: item.id,
        name: item.name,
        imageUrl: item.images?.[0]?.url ?? '',
        trackCount: item.tracks.total,
        snapshotId: item.snapshot_id,
      });
    }

    url = data.next;
  }

  return playlists;
}

/**
 * Fetch all tracks from a Spotify playlist and map them to Song objects.
 * Handles pagination automatically. Skips items where the track is null
 * (e.g. deleted tracks).
 */
export async function fetchPlaylistTracks(
  token: string,
  playlistId: string,
): Promise<Song[]> {
  const songs: Song[] = [];
  let url: string | null =
    `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=100`;

  while (url) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      throw new Error(
        `Failed to fetch playlist tracks (${response.status})`,
      );
    }

    const data = (await response.json()) as SpotifyTracksResponse;

    for (const item of data.items) {
      if (!item.track) continue;

      songs.push({
        id: item.track.id,
        name: item.track.name,
        artist: item.track.artists.map((a) => a.name).join(', '),
        albumArt: item.track.album.images?.[0]?.url ?? '',
        durationMs: item.track.duration_ms,
        uri: item.track.uri,
      });
    }

    url = data.next;
  }

  return songs;
}

// ---------------------------------------------------------------------------
// Playlist modification
// ---------------------------------------------------------------------------

/**
 * Replace the entire track list of a Spotify playlist with the given URIs,
 * effectively reordering (and/or adding/removing) tracks.
 *
 * Uses `PUT /v1/playlists/{playlistId}/tracks`.
 * Returns the new snapshot_id.
 */
export async function reorderPlaylistOnSpotify(
  token: string,
  playlistId: string,
  songUris: string[],
): Promise<string> {
  const response = await fetch(
    `https://api.spotify.com/v1/playlists/${playlistId}/tracks`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ uris: songUris }),
    },
  );

  if (!response.ok) {
    throw new Error(
      `Failed to reorder playlist tracks (${response.status})`,
    );
  }

  const data = (await response.json()) as { snapshot_id: string };
  return data.snapshot_id;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

interface SpotifySearchResponse {
  tracks: {
    items: {
      id: string;
      name: string;
      uri: string;
      artists: { name: string }[];
      album: { images: { url: string }[] };
      duration_ms: number;
    }[];
  };
}

/**
 * Search for tracks on Spotify.
 *
 * Uses `GET /v1/search?q={query}&type=track&limit={limit}`.
 */
export async function searchTracks(
  token: string,
  query: string,
  limit?: number,
): Promise<Song[]> {
  const params = new URLSearchParams({
    q: query,
    type: 'track',
    limit: String(limit ?? 20),
  });

  const response = await fetch(
    `https://api.spotify.com/v1/search?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  );

  if (!response.ok) {
    throw new Error(`Failed to search tracks (${response.status})`);
  }

  const data = (await response.json()) as SpotifySearchResponse;

  return data.tracks.items.map((item) => ({
    id: item.id,
    name: item.name,
    artist: item.artists.map((a) => a.name).join(', '),
    albumArt: item.album.images?.[0]?.url ?? '',
    durationMs: item.duration_ms,
    uri: item.uri,
  }));
}
