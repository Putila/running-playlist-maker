import type { TFunction } from 'i18next';

import { clockAfter } from '../../utils/raceDates.ts';
import { formatDecimal } from '../../utils/locale.ts';
import type { FuelMessage } from '../../utils/fueling.ts';

const SECONDS_PER_HOUR = 3600;

/**
 * Formatting shared by the Fuel views. It lives here so a distance, a message or
 * a countdown reads identically in the race schedule, the carb-load cards and
 * the hydration timeline.
 */

/** Metres along the route as '10.9 km'. One decimal, always with the unit. */
export function formatKm(meters: number): string {
  const km = Math.max(0, meters) / 1000;
  return `${formatDecimal(km, 1)} km`;
}

/** Keep a typed-in number inside the range the plan can actually use. */
export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Resolve one piece of advice from the nutrition engine.
 *
 * The engine hands out ids as plain strings, so the typed `t` cannot check them
 * at compile time; the cast is confined to this one function. Every id it can
 * produce is a key in fuel.json, and the fueling tests assert on those ids.
 */
export function resolveFuelMessage(t: TFunction, message: FuelMessage): string {
  const translate = t as unknown as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  return translate(message.id, message.values);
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
