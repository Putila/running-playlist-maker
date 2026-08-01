import { useCallback, useEffect, useState } from 'react';

/**
 * Read design tokens as real colour values.
 *
 * Almost everything in this app is styled from CSS custom properties, but
 * Leaflet paints its vector layers with SVG presentation attributes set from
 * JavaScript, and it only applies `className` when a layer is first created —
 * `setStyle()` ignores it. That made a CSS-driven route colour work in
 * development (where StrictMode mounts twice) and silently fall back to
 * Leaflet's default blue in production. Resolving the token to a value and
 * handing it to Leaflet as `color` is deterministic in both.
 *
 * Re-reads whenever the theme changes, so light mode still works. That means
 * watching two things: the OS preference (while the app is following it) and the
 * `data-theme` attribute the theme switcher writes. Watching only the media
 * query would leave the route drawn in the previous scheme's colour after a
 * manual switch, which is precisely the bug this hook exists to prevent.
 */
export function useThemeColors<T extends string>(
  names: readonly T[],
): Record<T, string> {
  const read = useCallback((): Record<T, string> => {
    const result = {} as Record<T, string>;
    if (typeof window === 'undefined') {
      for (const name of names) result[name] = '';
      return result;
    }
    const styles = getComputedStyle(document.documentElement);
    for (const name of names) {
      result[name] = styles.getPropertyValue(`--${name}`).trim();
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [names.join(',')]);

  const [colors, setColors] = useState<Record<T, string>>(read);

  useEffect(() => {
    setColors(read());
    const onChange = () => setColors(read());

    // The theme switcher writes data-theme on <html>; a manual light/dark change
    // never touches the media query.
    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(onChange);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme'],
      });
    }

    // Guarded: jsdom has no matchMedia, and a throw here would take the whole
    // component down rather than just losing the colour-scheme listener.
    const query =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    query?.addEventListener('change', onChange);

    return () => {
      observer?.disconnect();
      query?.removeEventListener('change', onChange);
    };
  }, [read]);

  return colors;
}
