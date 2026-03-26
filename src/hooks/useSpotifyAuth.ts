import { useState, useEffect, useCallback } from 'react';
import {
  getSpotifyAuthUrl,
  handleSpotifyCallback,
} from '../utils/spotify.ts';

const TOKEN_KEY = 'spotify_access_token';

interface UseSpotifyAuthResult {
  token: string | null;
  isAuthenticated: boolean;
  login: () => void;
  handleCallback: (code: string) => Promise<void>;
  logout: () => void;
}

export function useSpotifyAuth(): UseSpotifyAuthResult {
  const [token, setToken] = useState<string | null>(() =>
    sessionStorage.getItem(TOKEN_KEY),
  );

  // Check URL for ?code= parameter on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');

    if (code && !token) {
      handleSpotifyCallback(code)
        .then((accessToken) => {
          sessionStorage.setItem(TOKEN_KEY, accessToken);
          setToken(accessToken);
          // Clean up URL
          window.history.replaceState({}, '', window.location.pathname);
        })
        .catch((err) => {
          console.error('Spotify callback error:', err);
          // Clean up URL even on error
          window.history.replaceState({}, '', window.location.pathname);
        });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const login = useCallback(() => {
    getSpotifyAuthUrl().then((url) => {
      window.location.href = url;
    });
  }, []);

  const handleCallbackFn = useCallback(async (code: string) => {
    const accessToken = await handleSpotifyCallback(code);
    sessionStorage.setItem(TOKEN_KEY, accessToken);
    setToken(accessToken);
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem('spotify_code_verifier');
    setToken(null);
  }, []);

  return {
    token,
    isAuthenticated: !!token,
    login,
    handleCallback: handleCallbackFn,
    logout,
  };
}
