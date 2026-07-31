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
 * Re-reads when the colour scheme flips, so light mode still works.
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

    // Guarded: jsdom has no matchMedia, and a throw here would take the whole
    // component down rather than just losing the colour-scheme listener.
    if (typeof window.matchMedia !== 'function') return;

    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setColors(read());
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [read]);

  return colors;
}
