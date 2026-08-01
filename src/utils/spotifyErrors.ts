import type { TFunction } from 'i18next';

import { SpotifyApiError } from './spotify.ts';

/**
 * Turn a thrown Spotify failure into a sentence in the reader's language.
 *
 * Without this, every API failure surfaced as English regardless of the chosen
 * language: SpotifyApiError always carries a message, and the components' fallback
 * only applied when that message was empty — which never happened. So a Finnish
 * user saw "Failed to fetch playlists (503): Spotify is having trouble right now."
 *
 * The status is what gets translated, because it is the part that tells someone
 * what to do about it. Spotify's own message is English prose from a third party
 * and cannot be translated here, so it is offered separately as detail rather
 * than being the headline.
 */

/**
 * The error keys code hands around at runtime, as a union rather than `string`.
 *
 * t() is typed against en.ts, so a bare string is rejected — which is the point.
 * Narrowing to a union keeps that check: adding a key here that does not exist in
 * the translations is still a compile error.
 */
export type SpotifyErrorKey =
  | 'spotify.errors.expired'
  | 'spotify.errors.forbidden'
  | 'spotify.errors.notFound'
  | 'spotify.errors.rateLimited'
  | 'spotify.errors.serverError'
  | 'spotify.errors.unexpected'
  | 'spotify.errors.authDenied'
  | 'spotify.errors.authFailed'
  | 'spotify.errors.refreshFailed'
  | 'spotify.errors.signInStart'
  | 'spotify.errors.saveOrder';

const STATUS_KEYS: Record<number, SpotifyErrorKey> = {
  401: 'spotify.errors.expired',
  403: 'spotify.errors.forbidden',
  404: 'spotify.errors.notFound',
  429: 'spotify.errors.rateLimited',
};

function statusKey(status: number): SpotifyErrorKey {
  if (status in STATUS_KEYS) return STATUS_KEYS[status];
  if (status >= 500) return 'spotify.errors.serverError';
  return 'spotify.errors.unexpected';
}

/**
 * Status-derived key for a Spotify API failure, or null for anything else — an
 * offline phone, a DNS failure — where a status-based sentence would be a guess.
 *
 * Separate from translateSpotifyError because the places that need it most
 * (the auth hook, the store) have no translator: they store the key and the
 * component translates it at render.
 */
export function spotifyErrorKey(error: unknown): SpotifyErrorKey | null {
  return error instanceof SpotifyApiError ? statusKey(error.status) : null;
}

/**
 * `fallbackKey` names the operation that failed, e.g. 'music.errors.loadPlaylists'.
 * It is used for anything that is not a Spotify API error — an offline phone, a
 * DNS failure — where the status-based sentence would be a guess.
 */
export function translateSpotifyError(
  t: TFunction,
  error: unknown,
  fallbackKey: string,
): string {
  const translate = t as unknown as (key: string) => string;

  const key = spotifyErrorKey(error);
  return translate(key ?? fallbackKey);
}
