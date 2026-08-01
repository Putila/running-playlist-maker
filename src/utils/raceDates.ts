import { getActiveLocale } from './locale.ts';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Parse a 'YYYY-MM-DD' string as a date in the viewer's own timezone.
 *
 * `new Date('2026-08-22')` is parsed as UTC midnight, which lands on the
 * previous day for anyone west of Greenwich. Race dates are local dates, so
 * they are always built component-wise.
 */
export function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

/** Format a Date as 'YYYY-MM-DD' in local time. */
export function toIsoDateString(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** A new Date `days` later. Negative values move backwards. */
export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** True when the string is a well-formed, real calendar date. */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseLocalDate(value);
  return !Number.isNaN(date.getTime()) && toIsoDateString(date) === value;
}

/**
 * Whole days from `from` (default: today) until the given date. Negative once
 * the date has passed, or null when the input is not a valid date.
 */
export function daysUntil(isoDate: string, from: Date = new Date()): number | null {
  if (!isValidIsoDate(isoDate)) return null;
  const target = parseLocalDate(isoDate);
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  return Math.round((target.getTime() - start.getTime()) / MS_PER_DAY);
}

/** 'Saturday 22 August 2026' */
export function formatLongDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  return parseLocalDate(isoDate).toLocaleDateString(getActiveLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** '22 Aug' */
export function formatShortDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  return parseLocalDate(isoDate).toLocaleDateString(getActiveLocale(), {
    day: 'numeric',
    month: 'short',
  });
}

/** 'Sat 22 Aug' */
export function formatWeekdayShortDate(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) return isoDate;
  return parseLocalDate(isoDate).toLocaleDateString(getActiveLocale(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** Minutes past midnight for an 'HH:MM' string, or null when malformed. */
export function parseClock(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Wall-clock time as 'HH:MM' after `elapsedSeconds` from a 'HH:MM' start.
 * Wraps past midnight. Returns null when the start time is malformed.
 */
export function clockAfter(startTime: string, elapsedSeconds: number): string | null {
  const startMinutes = parseClock(startTime);
  if (startMinutes === null) return null;
  const total = Math.round(startMinutes * 60 + elapsedSeconds);
  const dayMinutes = Math.floor(total / 60) % (24 * 60);
  const wrapped = (dayMinutes + 24 * 60) % (24 * 60);
  const hours = Math.floor(wrapped / 60);
  const minutes = wrapped % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

/**
 * Compact elapsed duration: '48 min' under an hour, '1 h 32 min' above.
 */
export function formatDurationWords(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

/** 'M:SS' elapsed clock, for times under an hour. */
export function formatMinutesSeconds(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

/**
 * Elapsed race clock that stays readable at any duration: 'M:SS' under an hour
 * and 'H:MM:SS' beyond it.
 *
 * Plain formatMinutesSeconds would render 105 minutes as '105:03', which nobody
 * reads as an hour and three quarters.
 */
export function formatElapsed(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 3600) return formatMinutesSeconds(safe);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const rest = safe % 60;
  return `${hours}:${minutes.toString().padStart(2, '0')}:${rest
    .toString()
    .padStart(2, '0')}`;
}
