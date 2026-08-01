import { useCallback, useEffect, useState } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'mara_theme';

function isPreference(value: string | null): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function readStoredPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isPreference(stored) ? stored : 'system';
  } catch {
    // Private mode or a blocked store: follow the system and move on.
    return 'system';
  }
}

function systemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'dark';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  return preference === 'system' ? systemTheme() : preference;
}

/**
 * Apply a resolved theme to the document.
 *
 * The attribute is always a concrete 'light' or 'dark', never 'system'. That is
 * what lets index.css hold one set of light overrides under
 * `:root[data-theme='light']` instead of duplicating them for the media query and
 * again for the manual override — two copies that would drift.
 *
 * `color-scheme` goes with it so native form controls, scrollbars and the
 * date/time pickers match rather than staying at the OS setting.
 */
export function applyTheme(theme: ResolvedTheme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
}

/**
 * Light, dark, or whatever the phone is set to.
 *
 * The initial attribute is set by an inline script in index.html rather than
 * here, because doing it in React means one frame of the wrong theme on every
 * cold load — a white flash on a dark phone at 6am is exactly the kind of thing
 * that gets noticed.
 */
export function useTheme(): {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (next: ThemePreference) => void;
} {
  const [preference, setPreferenceState] = useState<ThemePreference>(
    readStoredPreference,
  );
  const [resolved, setResolved] = useState<ResolvedTheme>(() =>
    resolveTheme(readStoredPreference()),
  );

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // The choice still applies for this session.
    }
    const theme = resolveTheme(next);
    setResolved(theme);
    applyTheme(theme);
  }, []);

  // Only while following the system: a manual choice must not be overridden
  // when the phone flips to night mode.
  useEffect(() => {
    if (preference !== 'system') return;
    if (typeof window.matchMedia !== 'function') return;

    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      const theme = systemTheme();
      setResolved(theme);
      applyTheme(theme);
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [preference]);

  return { preference, resolved, setPreference };
}
