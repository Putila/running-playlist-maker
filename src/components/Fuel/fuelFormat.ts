import { clockAfter } from '../../utils/raceDates.ts';

const SECONDS_PER_HOUR = 3600;

/**
 * Formatting shared by the Fuel views. It lives here so a distance, a range or
 * a countdown reads identically in the race schedule, the carb-load cards and
 * the hydration timeline.
 */

/** Metres along the route as '10.9 km'. One decimal, always with the unit. */
export function formatKm(meters: number): string {
  const km = Math.max(0, meters) / 1000;
  return `${km.toFixed(1)} km`;
}

/** Keep a typed-in number inside the range the plan can actually use. */
export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** A [low, high] tuple as '0.5-1.5', using an en dash. */
export function formatRange(range: [number, number]): string {
  const [low, high] = range;
  return `${low}–${high}`;
}

/**
 * Wall-clock time for something that happens `hoursBefore` the start, e.g. the
 * 4 h pre-race drink of a 15:00 race becomes '11:00'. Null when the race start
 * time is not a usable clock.
 */
export function clockBeforeStart(
  raceStartTime: string,
  hoursBefore: number,
): string | null {
  return clockAfter(raceStartTime, -hoursBefore * SECONDS_PER_HOUR);
}
