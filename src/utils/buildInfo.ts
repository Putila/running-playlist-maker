/**
 * Which build is running.
 *
 * Injected by vite.config.ts at build time. The point is diagnostic: a stale
 * cached document looks identical to a fresh one, so without a visible stamp
 * there is no way to tell from a phone whether a deploy actually arrived.
 */

declare const __APP_REVISION__: string;
declare const __APP_BUILT_AT__: string;

/** Short git commit hash, or 'dev' in a checkout without git. */
export const APP_REVISION: string =
  typeof __APP_REVISION__ === 'string' ? __APP_REVISION__ : 'dev';

/** ISO timestamp of when the bundle was built. */
export const APP_BUILT_AT: string =
  typeof __APP_BUILT_AT__ === 'string' ? __APP_BUILT_AT__ : '';

/** Build time in the active locale, or null if it was not stamped. */
export function formatBuildTime(locale: string): string | null {
  if (!APP_BUILT_AT) return null;
  const date = new Date(APP_BUILT_AT);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
