/**
 * The active Intl locale, and the number formatting that depends on it.
 *
 * This is a module-level variable rather than a parameter threaded through every
 * formatter because the alternative is adding a `locale` argument to about forty
 * pure date and number helpers and every one of their call sites. The i18n layer
 * sets it once on load and again on every language change; tests set it directly.
 *
 * It matters more than it looks: Finnish writes a distance as 21,42 km and a date
 * as 22.8.2026, so leaving these hardcoded to en-GB would leave the app half
 * translated in exactly the places a runner looks most.
 */

const DEFAULT_LOCALE = 'en-GB';

let activeLocale: string = DEFAULT_LOCALE;

export function setActiveLocale(locale: string): void {
  activeLocale = locale;
}

export function getActiveLocale(): string {
  return activeLocale;
}

/**
 * Cached formatters. Constructing an Intl.NumberFormat is comparatively
 * expensive and these run inside render for every row of a splits list.
 */
const decimalFormatters = new Map<string, Intl.NumberFormat>();

function decimalFormatter(digits: number): Intl.NumberFormat {
  const key = `${activeLocale}:${digits}`;
  let formatter = decimalFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(activeLocale, {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    decimalFormatters.set(key, formatter);
  }
  return formatter;
}

/**
 * A number with a fixed number of decimals, in the active locale.
 *
 * Replaces `toFixed(n)` wherever the result is shown to someone. A non-finite
 * value formats as a dash rather than "NaN".
 */
export function formatDecimal(value: number, digits: number): string {
  if (!Number.isFinite(value)) return '–';
  return decimalFormatter(digits).format(value);
}

/** A whole number in the active locale, so thousands group correctly. */
export function formatInteger(value: number): string {
  if (!Number.isFinite(value)) return '–';
  return decimalFormatter(0).format(Math.round(value));
}
