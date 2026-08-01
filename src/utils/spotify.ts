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
// Token storage
// ---------------------------------------------------------------------------

/**
 * A complete set of Spotify credentials.
 *
 * `expiresAt` is an absolute epoch-milliseconds timestamp, not a duration, so
 * it stays meaningful after being persisted and read back later.
 */
export interface SpotifyTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
}

/**
 * Storage keys used by this module.
 *
 * The access token stays in sessionStorage because it is short-lived and
 * should not outlive the tab. The refresh token and expiry go to
 * localStorage so that closing the tab on a phone does not end the session.
 */
const STORAGE_KEYS = {
  accessToken: 'spotify_access_token',
  codeVerifier: 'spotify_code_verifier',
  refreshToken: 'spotify_refresh_token',
  expiresAt: 'spotify_token_expires_at',
} as const;

/** Refresh the access token when it expires within this many milliseconds. */
export const TOKEN_REFRESH_MARGIN_MS = 60_000;

/**
 * Persist a token set. The access token goes to sessionStorage; the refresh
 * token and expiry go to localStorage.
 */
export function saveTokens(tokens: SpotifyTokens): void {
  sessionStorage.setItem(STORAGE_KEYS.accessToken, tokens.accessToken);
  localStorage.setItem(STORAGE_KEYS.expiresAt, String(tokens.expiresAt));
  if (tokens.refreshToken) {
    localStorage.setItem(STORAGE_KEYS.refreshToken, tokens.refreshToken);
  }
}

/**
 * Read the persisted token set.
 *
 * Returns null when neither an access token nor a refresh token is stored.
 * The access token may be an empty string when only the refresh token
 * survived (for example after the tab was closed and sessionStorage cleared),
 * which signals that a refresh is needed before any API call.
 */
export function loadStoredTokens(): SpotifyTokens | null {
  const accessToken = sessionStorage.getItem(STORAGE_KEYS.accessToken) ?? '';
  const refreshToken = localStorage.getItem(STORAGE_KEYS.refreshToken);

  if (!accessToken && !refreshToken) return null;

  const rawExpiresAt = localStorage.getItem(STORAGE_KEYS.expiresAt);
  const parsedExpiresAt = rawExpiresAt === null ? NaN : Number(rawExpiresAt);

  return {
    accessToken,
    refreshToken,
    expiresAt: Number.isFinite(parsedExpiresAt) ? parsedExpiresAt : 0,
  };
}

/**
 * Remove every stored Spotify credential, including the in-flight PKCE
 * code_verifier. Used on logout and whenever a refresh fails.
 */
export function clearStoredTokens(): void {
  sessionStorage.removeItem(STORAGE_KEYS.accessToken);
  sessionStorage.removeItem(STORAGE_KEYS.codeVerifier);
  localStorage.removeItem(STORAGE_KEYS.refreshToken);
  localStorage.removeItem(STORAGE_KEYS.expiresAt);
}

/**
 * Report whether an access token is missing, already expired, or will expire
 * within `marginMs`. Pass `now` explicitly so callers stay deterministic.
 */
export function isAccessTokenExpiring(
  tokens: SpotifyTokens,
  now: number,
  marginMs: number = TOKEN_REFRESH_MARGIN_MS,
): boolean {
  if (!tokens.accessToken) return true;
  return tokens.expiresAt - now <= marginMs;
}

// ---------------------------------------------------------------------------
// Auth flow
// ---------------------------------------------------------------------------

const SCOPES = 'playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private';

const TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token';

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
  sessionStorage.setItem(STORAGE_KEYS.codeVerifier, codeVerifier);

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
 * Turn a failed token-endpoint response into an Error.
 *
 * The accounts endpoint reports problems as
 * `{ error: "invalid_grant", error_description: "..." }`, which is a
 * different shape from the Web API's error object.
 */
async function tokenEndpointError(
  response: Response,
  action: string,
): Promise<Error> {
  const body = await response.text().catch(() => '');
  let detail = body;

  try {
    const parsed = JSON.parse(body) as {
      error?: string;
      error_description?: string;
    };
    detail = parsed.error_description ?? parsed.error ?? body;
  } catch {
    // Body was not JSON; fall back to the raw text.
  }

  return new Error(`Spotify ${action} failed (${response.status}): ${detail}`);
}

/**
 * Read a successful token response into a SpotifyTokens object.
 *
 * `fallbackRefreshToken` is kept when the response omits `refresh_token`,
 * which Spotify is allowed to do on a refresh.
 */
function readTokenResponse(
  data: {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  },
  now: number,
  fallbackRefreshToken: string | null,
): SpotifyTokens {
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? fallbackRefreshToken,
    expiresAt: now + (data.expires_in ?? 3600) * 1000,
  };
}

/**
 * Exchange an authorization code for a token set using PKCE.
 *
 * Reads the code_verifier from sessionStorage (stored during auth URL
 * creation), persists the resulting tokens and returns them.
 */
export async function handleSpotifyCallback(
  code: string,
  now: number = Date.now(),
): Promise<SpotifyTokens> {
  const clientId = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string;
  const redirectUri = import.meta.env.VITE_SPOTIFY_REDIRECT_URI as string;
  const codeVerifier = sessionStorage.getItem(STORAGE_KEYS.codeVerifier);

  if (!codeVerifier) {
    throw new Error(
      'No code_verifier found in sessionStorage. Did you initiate the auth flow?',
    );
  }

  const response = await fetch(TOKEN_ENDPOINT, {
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
    throw await tokenEndpointError(response, 'token exchange');
  }

  const data = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  const tokens = readTokenResponse(data, now, null);

  saveTokens(tokens);
  sessionStorage.removeItem(STORAGE_KEYS.codeVerifier);

  return tokens;
}

/**
 * Exchange a refresh token for a fresh access token.
 *
 * Uses `grant_type=refresh_token` with the public client_id only; PKCE apps
 * have no client secret. Spotify may omit `refresh_token` from the response,
 * in which case the supplied `refreshToken` is carried forward.
 *
 * The returned tokens are persisted before being returned.
 */
export async function refreshAccessToken(
  refreshToken: string,
  now: number = Date.now(),
): Promise<SpotifyTokens> {
  const clientId = import.meta.env.VITE_SPOTIFY_CLIENT_ID as string;

  const response = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
    }),
  });

  if (!response.ok) {
    throw await tokenEndpointError(response, 'token refresh');
  }

  const data = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  const tokens = readTokenResponse(data, now, refreshToken);

  saveTokens(tokens);

  return tokens;
}

// ---------------------------------------------------------------------------
// Request helper: rate limiting and error mapping
// ---------------------------------------------------------------------------

/**
 * An error raised by a Spotify Web API call.
 *
 * `isAuthError` marks the 401 case so callers can trigger a token refresh or
 * a fresh login instead of showing a generic failure.
 */
export class SpotifyApiError extends Error {
  status: number;
  retryAfter?: number;
  isAuthError: boolean;

  constructor(
    message: string,
    status: number,
    options: { retryAfter?: number } = {},
  ) {
    super(message);
    this.name = 'SpotifyApiError';
    this.status = status;
    this.retryAfter = options.retryAfter;
    this.isAuthError = status === 401;
  }
}

/** Maximum number of retries after the initial attempt. */
const MAX_RETRIES = 3;

/** Base delay for exponential backoff when Retry-After is absent. */
const BACKOFF_BASE_MS = 500;

/** Upper bound on a single backoff wait, so a phone never stalls for minutes. */
const BACKOFF_MAX_MS = 8000;

/**
 * Floor on any retry wait. Guarantees we never retry in a tight loop even if
 * Spotify answers with `Retry-After: 0`.
 */
const MIN_RETRY_DELAY_MS = 100;

/**
 * Resolve after `ms` milliseconds. Kept separate so tests can drive it with
 * fake timers.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Compute the backoff delay for a zero-based retry attempt.
 *
 * Doubles the base delay per attempt, caps the result, and adds up to one
 * base delay of jitter so concurrent clients do not retry in lockstep.
 */
function backoffDelayMs(attempt: number, random: number): number {
  const exponential = Math.min(
    BACKOFF_BASE_MS * 2 ** attempt,
    BACKOFF_MAX_MS,
  );
  return exponential + Math.floor(random * BACKOFF_BASE_MS);
}

/**
 * Read the Retry-After header as a whole number of seconds.
 * Returns null when the header is missing or not a usable number.
 */
function parseRetryAfter(response: Response): number | null {
  const raw = response.headers?.get?.('Retry-After');
  if (raw === null || raw === undefined || raw.trim() === '') return null;

  const seconds = Number(raw);
  if (!Number.isFinite(seconds) || seconds < 0) return null;

  return seconds;
}

/**
 * Extract the `message` field from a Spotify Web API error body
 * (`{ error: { status, message } }`). Returns null when absent or unparsable.
 */
async function readErrorMessage(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as {
      error?: { status?: number; message?: string } | string;
      error_description?: string;
    };

    if (typeof body.error === 'string') {
      return body.error_description ?? body.error;
    }

    return body.error?.message ?? null;
  } catch {
    return null;
  }
}

/**
 * Describe an HTTP status in terms a user of this app can act on.
 */
function describeStatus(status: number): string {
  if (status === 401) {
    return 'Your Spotify session has expired. Please log in again.';
  }
  if (status === 403) {
    return 'Spotify refused this request. You may not have permission to change this playlist.';
  }
  if (status === 404) {
    return 'Spotify could not find that item. It may have been deleted.';
  }
  if (status === 429) {
    return 'Spotify is rate limiting this app. Please try again in a moment.';
  }
  if (status >= 500) {
    return 'Spotify is having trouble right now. Please try again shortly.';
  }
  return 'Unexpected Spotify error.';
}

/**
 * Perform a Spotify Web API request with rate-limit handling and error
 * mapping. Every API call in this module goes through here.
 *
 * On HTTP 429 the Retry-After header is honoured; when it is absent an
 * exponential backoff with jitter is used instead. After MAX_RETRIES retries
 * the error is thrown. All other failures throw a SpotifyApiError carrying
 * the status and, when present, Spotify's own error message.
 *
 * `action` names the operation for the error message, e.g. 'fetch playlists'.
 */
async function spotifyRequest<T>(
  url: string,
  init: RequestInit,
  action: string,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, init);

    if (response.ok) {
      return (await response.json()) as T;
    }

    const retryAfter = response.status === 429
      ? parseRetryAfter(response)
      : null;

    if (response.status === 429 && attempt < MAX_RETRIES) {
      const delay = retryAfter !== null
        ? retryAfter * 1000
        : backoffDelayMs(attempt, Math.random());
      await sleep(Math.max(MIN_RETRY_DELAY_MS, delay));
      continue;
    }

    const specMessage = await readErrorMessage(response);
    const detail = specMessage ?? describeStatus(response.status);

    throw new SpotifyApiError(
      `Failed to ${action} (${response.status}): ${detail}`,
      response.status,
      retryAfter !== null ? { retryAfter } : {},
    );
  }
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
    /** Present on full track objects, which the items endpoint returns. */
    external_ids?: { isrc?: string };
  } | null;
}

interface SpotifyTracksResponse {
  items: SpotifyTrackItem[];
  next: string | null;
}

/**
 * Fetch all of the current user's playlists from Spotify.
 * Handles pagination automatically.
 *
 * Uses `GET /v1/me/playlists`, which is the current (non-deprecated)
 * endpoint per the OpenAPI schema (operationId
 * get-a-list-of-current-users-playlists), verified 2026-07-31.
 */
export async function fetchUserPlaylists(
  token: string,
): Promise<SpotifyPlaylist[]> {
  const playlists: SpotifyPlaylist[] = [];
  let url: string | null =
    'https://api.spotify.com/v1/me/playlists?limit=50';

  while (url) {
    // The annotation is required: without it `data` and `url` would infer
    // circularly through the `url = data.next` assignment below.
    const data: SpotifyPlaylistsResponse =
      await spotifyRequest<SpotifyPlaylistsResponse>(
        url,
        { headers: { Authorization: `Bearer ${token}` } },
        'fetch playlists',
      );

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
 *
 * Uses `GET /v1/playlists/{id}/items`. Verified against the OpenAPI schema on
 * 2026-07-31: `/playlists/{playlist_id}/items` exists (operationId
 * get-playlists-items) and `/playlists/{playlist_id}/tracks` is marked
 * `deprecated: true`. Both return the same PagingPlaylistTrackObject shape.
 */
export async function fetchPlaylistTracks(
  token: string,
  playlistId: string,
): Promise<Song[]> {
  const songs: Song[] = [];
  let url: string | null =
    `https://api.spotify.com/v1/playlists/${playlistId}/items?limit=100`;

  while (url) {
    // The annotation is required: without it `data` and `url` would infer
    // circularly through the `url = data.next` assignment below.
    const data: SpotifyTracksResponse =
      await spotifyRequest<SpotifyTracksResponse>(
        url,
        { headers: { Authorization: `Bearer ${token}` } },
        'fetch playlist tracks',
      );

    for (const item of data.items) {
      if (!item.track) continue;

      songs.push({
        id: item.track.id,
        name: item.track.name,
        artist: item.track.artists.map((a) => a.name).join(', '),
        albumArt: item.track.album.images?.[0]?.url ?? '',
        durationMs: item.track.duration_ms,
        uri: item.track.uri,
        isrc: item.track.external_ids?.isrc,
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
 * Uses `PUT /v1/playlists/{playlistId}/items`. Verified against the OpenAPI
 * schema on 2026-07-31: operationId reorder-or-replace-playlists-items; the
 * `/tracks` variant is marked `deprecated: true`.
 * Returns the new snapshot_id.
 */
export async function reorderPlaylistOnSpotify(
  token: string,
  playlistId: string,
  songUris: string[],
): Promise<string> {
  const data = await spotifyRequest<{ snapshot_id: string }>(
    `https://api.spotify.com/v1/playlists/${playlistId}/items`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ uris: songUris }),
    },
    'reorder playlist tracks',
  );

  return data.snapshot_id;
}

// ---------------------------------------------------------------------------
// Playlist creation
// ---------------------------------------------------------------------------

export interface CreatedPlaylist {
  id: string;
  name: string;
  /** Link to open it in a Spotify client. */
  externalUrl: string;
}

/** Spotify's documented ceiling for one add-items request. */
export const MAX_URIS_PER_ADD = 100;

/**
 * Create an empty playlist for the signed-in user.
 *
 * Uses `POST /v1/me/playlists` (operationId create-playlist), verified against
 * the OpenAPI schema on 2026-08-01. Note that the older
 * `POST /v1/users/{user_id}/playlists` is marked `deprecated: true` and points
 * here instead — and using it would also have meant calling `GET /v1/me` for the
 * user id, which the schema gates behind `user-read-private`/`user-read-email`.
 * This endpoint needs neither, so no extra scope is requested.
 *
 * Private by default: a generated mix should not appear on someone's profile
 * unless they ask for it.
 */
export async function createPlaylist(
  token: string,
  name: string,
  options: { description?: string; isPublic?: boolean } = {},
): Promise<CreatedPlaylist> {
  const data = await spotifyRequest<{
    id: string;
    name: string;
    external_urls?: { spotify?: string };
  }>(
    'https://api.spotify.com/v1/me/playlists',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name,
        public: options.isPublic ?? false,
        ...(options.description ? { description: options.description } : {}),
      }),
    },
    'create playlist',
  );

  return {
    id: data.id,
    name: data.name,
    externalUrl: data.external_urls?.spotify ?? '',
  };
}

/**
 * Append tracks to a playlist.
 *
 * Uses `POST /v1/playlists/{id}/items` (operationId add-items-to-playlist),
 * verified 2026-08-01; the `/tracks` variant is deprecated. The schema caps one
 * request at 100 URIs, so this batches — and sends the batches in sequence,
 * because they append and firing them in parallel would scramble the order.
 *
 * `onProgress` reports URIs added so far, for a long mix.
 */
export async function addTracksToPlaylist(
  token: string,
  playlistId: string,
  uris: string[],
  onProgress?: (added: number, total: number) => void,
): Promise<void> {
  for (let start = 0; start < uris.length; start += MAX_URIS_PER_ADD) {
    const batch = uris.slice(start, start + MAX_URIS_PER_ADD);

    await spotifyRequest<{ snapshot_id: string }>(
      `https://api.spotify.com/v1/playlists/${playlistId}/items`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ uris: batch }),
      },
      'add tracks to playlist',
    );

    onProgress?.(Math.min(start + batch.length, uris.length), uris.length);
  }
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
      external_ids?: { isrc?: string };
    }[];
  };
}

/**
 * Search for tracks on Spotify.
 *
 * Uses `GET /v1/search?q={query}&type=track&limit={limit}` (operationId
 * search), verified against the OpenAPI schema on 2026-07-31.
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

  const data = await spotifyRequest<SpotifySearchResponse>(
    `https://api.spotify.com/v1/search?${params.toString()}`,
    { headers: { Authorization: `Bearer ${token}` } },
    'search tracks',
  );

  return data.tracks.items.map((item) => ({
    id: item.id,
    name: item.name,
    artist: item.artists.map((a) => a.name).join(', '),
    albumArt: item.album.images?.[0]?.url ?? '',
    durationMs: item.duration_ms,
    uri: item.uri,
    isrc: item.external_ids?.isrc,
  }));
}
