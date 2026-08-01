import { useState, useEffect, useCallback, useRef } from 'react';
import {
  getSpotifyAuthUrl,
  handleSpotifyCallback,
  refreshAccessToken,
  loadStoredTokens,
  saveTokens,
  clearStoredTokens,
  isAccessTokenExpiring,
  TOKEN_REFRESH_MARGIN_MS,
} from '../utils/spotify.ts';
import type { SpotifyTokens } from '../utils/spotify.ts';
import { spotifyErrorKey, type SpotifyErrorKey } from '../utils/spotifyErrors.ts';

interface UseSpotifyAuthResult {
  token: string | null;
  isAuthenticated: boolean;
  isRestoring: boolean;
  login: () => void;
  handleCallback: (code: string) => Promise<void>;
  logout: () => void;
  /** A translation key: this hook has no translator, and the value is rendered. */
  error: SpotifyErrorKey | null;
}

/**
 * Shortest gap between scheduled refreshes. Keeps a stale or malformed expiry
 * from turning the refresh timer into a request loop.
 */
const MIN_REFRESH_DELAY_MS = 5_000;

/**
 * In-flight (and completed) code exchanges, keyed by authorization code.
 *
 * Module scoped on purpose. An authorization code is single-use, and React's
 * StrictMode mounts effects twice in development, so the second mount must
 * await the same promise instead of posting the code again and failing with
 * invalid_grant.
 */
const codeExchanges = new Map<string, Promise<SpotifyTokens>>();

/**
 * Exchange an authorization code at most once per page lifetime.
 */
function exchangeCodeOnce(code: string): Promise<SpotifyTokens> {
  const existing = codeExchanges.get(code);
  if (existing) return existing;

  const started = handleSpotifyCallback(code);
  codeExchanges.set(code, started);
  return started;
}

/**
 * Translation key for the `error` query parameter Spotify appends to the
 * redirect. `access_denied` is the common case: the user pressed "Cancel" on the
 * consent screen.
 *
 * A key rather than a sentence, because this hook has no access to a translator
 * and the value ends up on screen. The raw OAuth code is deliberately dropped
 * from the message — it is opaque and not actionable — and logged instead.
 */
function describeAuthError(code: string): SpotifyErrorKey {
  if (code === 'access_denied') return 'spotify.errors.authDenied';
  console.warn(`Spotify authorization failed: ${code}`);
  return 'spotify.errors.authFailed';
}

/**
 * The asynchronous follow-up work the mount effect still has to do, once the
 * synchronous part of session restoration has been settled.
 */
type RestorePlan =
  | { kind: 'none' }
  | { kind: 'exchange'; code: string }
  | { kind: 'refresh'; refreshToken: string };

interface InitialAuthState {
  tokens: SpotifyTokens | null;
  error: SpotifyErrorKey | null;
  plan: RestorePlan;
  /** Strip the OAuth query parameters from the address bar. */
  cleanUrl: boolean;
  /** Drop unusable leftovers from storage. */
  purgeStorage: boolean;
}

/**
 * Work out everything about the session that can be decided synchronously:
 * the OAuth redirect parameters and any persisted tokens.
 *
 * Deciding this during the first render rather than in an effect avoids a
 * spurious logged-out frame, and keeps the effect free of synchronous state
 * updates.
 */
function computeInitialAuthState(now: number): InitialAuthState {
  const params = new URLSearchParams(window.location.search);
  const authError = params.get('error');
  const code = params.get('code');

  // Spotify sends ?error= when the user declines consent.
  if (authError) {
    return {
      tokens: null,
      error: describeAuthError(authError),
      plan: { kind: 'none' },
      cleanUrl: true,
      purgeStorage: false,
    };
  }

  if (code) {
    return {
      tokens: null,
      error: null,
      plan: { kind: 'exchange', code },
      cleanUrl: true,
      purgeStorage: false,
    };
  }

  const stored = loadStoredTokens();

  if (!stored) {
    return {
      tokens: null,
      error: null,
      plan: { kind: 'none' },
      cleanUrl: false,
      purgeStorage: false,
    };
  }

  if (!isAccessTokenExpiring(stored, now)) {
    return {
      tokens: stored,
      error: null,
      plan: { kind: 'none' },
      cleanUrl: false,
      purgeStorage: false,
    };
  }

  if (stored.refreshToken) {
    return {
      tokens: null,
      error: null,
      plan: { kind: 'refresh', refreshToken: stored.refreshToken },
      cleanUrl: false,
      purgeStorage: false,
    };
  }

  // The access token is spent and there is nothing to refresh with.
  return {
    tokens: null,
    error: null,
    plan: { kind: 'none' },
    cleanUrl: false,
    purgeStorage: true,
  };
}

/**
 * Manage the Spotify PKCE session: restore persisted tokens on mount, handle
 * the OAuth redirect, and keep the access token fresh by refreshing it
 * shortly before it expires.
 *
 * A failed refresh drops back to the logged-out state and clears storage, so
 * a stale refresh token cannot wedge the app.
 */
export function useSpotifyAuth(): UseSpotifyAuthResult {
  // Computed once per component instance, before the first render commits.
  // A lazy initializer is the right place for this: it reads the address bar
  // and storage, which must not happen on every render.
  const [initial] = useState<InitialAuthState>(() =>
    computeInitialAuthState(Date.now()),
  );

  const [tokens, setTokens] = useState<SpotifyTokens | null>(initial.tokens);
  const [error, setError] = useState<SpotifyErrorKey | null>(initial.error);
  const [isRestoring, setIsRestoring] = useState(initial.plan.kind !== 'none');

  // Guards state updates from a refresh that lands after unmount.
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const applyTokens = useCallback((next: SpotifyTokens) => {
    saveTokens(next);
    setTokens(next);
    setError(null);
  }, []);

  const doRefresh = useCallback(
    async (refreshToken: string) => {
      try {
        const next = await refreshAccessToken(refreshToken);
        if (!mountedRef.current) return;
        applyTokens(next);
      } catch (err) {
        // Purge regardless of mount state: this refresh token is dead.
        clearStoredTokens();
        if (!mountedRef.current) return;
        setTokens(null);
        // The key is used unconditionally rather than through messageOf: the
        // value is rendered, and preferring err.message would put English on
        // screen in every language — which is precisely what it used to do.
        console.warn('Spotify token refresh failed', err);
        setError(spotifyErrorKey(err) ?? 'spotify.errors.refreshFailed');
      }
    },
    [applyTokens],
  );

  // Finish the OAuth redirect or the session restore started during render.
  useEffect(() => {
    if (initial.cleanUrl) {
      window.history.replaceState({}, '', window.location.pathname);
    }

    if (initial.purgeStorage) {
      clearStoredTokens();
    }

    const plan = initial.plan;
    if (plan.kind === 'none') return;

    let cancelled = false;
    const finishRestoring = () => {
      if (!cancelled) setIsRestoring(false);
    };

    // Both paths end in a token set, so they share one continuation. Every
    // state update happens in a promise callback, never in the effect body.
    const pending =
      plan.kind === 'exchange'
        ? exchangeCodeOnce(plan.code)
        : refreshAccessToken(plan.refreshToken);

    pending
      .then((next) => {
        if (cancelled) return;
        applyTokens(next);
      })
      .catch((err: unknown) => {
        // A refresh token that no longer works must not be retried on reload.
        if (plan.kind === 'refresh') clearStoredTokens();
        if (cancelled) return;
        console.warn('Spotify session restore failed', err);
        setError(
          spotifyErrorKey(err) ??
            (plan.kind === 'refresh'
              ? 'spotify.errors.refreshFailed'
              : 'spotify.errors.authFailed'),
        );
      })
      .finally(finishRestoring);

    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the access token fresh. Re-runs (and so reschedules) whenever the
  // token set changes, and clears the pending timer on unmount.
  useEffect(() => {
    const refreshToken = tokens?.refreshToken;
    if (!tokens || !refreshToken) return;

    // Floored so an already-expired token (or a pathologically short
    // expires_in) triggers one prompt refresh rather than a spin of requests.
    const delay = Math.max(
      MIN_REFRESH_DELAY_MS,
      tokens.expiresAt - Date.now() - TOKEN_REFRESH_MARGIN_MS,
    );

    const timerId = setTimeout(() => {
      void doRefresh(refreshToken);
    }, delay);

    return () => {
      clearTimeout(timerId);
    };
  }, [tokens, doRefresh]);

  const login = useCallback(() => {
    getSpotifyAuthUrl()
      .then((url) => {
        window.location.href = url;
      })
      .catch((err: unknown) => {
        // messageOf is not used here: the value is rendered, so it has to be a
        // key rather than whatever prose the failure carried.
        void err;
        setError('spotify.errors.signInStart');
      });
  }, []);

  const handleCallbackFn = useCallback(
    async (code: string) => {
      const next = await exchangeCodeOnce(code);
      applyTokens(next);
    },
    [applyTokens],
  );

  const logout = useCallback(() => {
    clearStoredTokens();
    setTokens(null);
    setError(null);
  }, []);

  return {
    token: tokens?.accessToken ?? null,
    isAuthenticated: !!tokens?.accessToken,
    isRestoring,
    login,
    handleCallback: handleCallbackFn,
    logout,
    error,
  };
}
