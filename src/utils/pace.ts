import type { PaceEntry } from '../types/index.ts';

/**
 * Format a decimal minutes-per-km value as "M:SS".
 * Example: 5.5 -> "5:30", 4.083... -> "4:05"
 */
export function formatPace(minutesPerKm: number): string {
  const wholeMins = Math.floor(minutesPerKm);
  const seconds = Math.round((minutesPerKm - wholeMins) * 60);

  // Handle the edge case where rounding pushes seconds to 60
  if (seconds === 60) {
    return `${wholeMins + 1}:00`;
  }

  return `${wholeMins}:${seconds.toString().padStart(2, '0')}`;
}

/**
 * Parse a "M:SS" pace string into decimal minutes-per-km.
 * Example: "5:30" -> 5.5, "4:05" -> 4.0833...
 */
export function parsePace(paceStr: string): number {
  const parts = paceStr.split(':');
  if (parts.length !== 2) {
    throw new Error(`Invalid pace format: "${paceStr}". Expected "M:SS".`);
  }

  const minutes = parseInt(parts[0], 10);
  const seconds = parseInt(parts[1], 10);

  if (isNaN(minutes) || isNaN(seconds) || seconds < 0 || seconds >= 60) {
    throw new Error(`Invalid pace format: "${paceStr}". Expected "M:SS" with seconds 0-59.`);
  }

  return minutes + seconds / 60;
}

/**
 * Calculate the time (in seconds) to cover a given distance at a given pace.
 */
export function calculateSegmentTime(
  distanceMeters: number,
  paceMinPerKm: number,
): number {
  const distanceKm = distanceMeters / 1000;
  const timeMinutes = distanceKm * paceMinPerKm;
  return timeMinutes * 60; // convert to seconds
}

/**
 * Generate default pace entries for each full and partial km of a route.
 * Each entry gets the same default pace.
 */
export function generateDefaultPaces(
  totalDistanceKm: number,
  defaultPace: number,
): PaceEntry[] {
  const count = Math.ceil(totalDistanceKm);
  if (count <= 0) return [];

  const paces: PaceEntry[] = [];
  for (let i = 0; i < count; i++) {
    paces.push({ kmIndex: i, paceMinPerKm: defaultPace });
  }
  return paces;
}
