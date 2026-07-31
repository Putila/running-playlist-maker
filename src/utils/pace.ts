import type { PaceEntry, TrackPoint } from '../types/index.ts';

/**
 * Parse a total-time string in "H:MM:SS" or "H:MM" format into total seconds.
 * "1:30:00" -> 5400, "2:00" -> 7200
 */
export function parseTime(timeStr: string): number {
  const parts = timeStr.split(':');
  if (parts.length === 3) {
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const s = parseInt(parts[2], 10);
    if (isNaN(h) || isNaN(m) || isNaN(s) || h < 0 || m < 0 || s < 0 || m >= 60 || s >= 60) {
      throw new Error(`Invalid time format: "${timeStr}". Expected "H:MM:SS".`);
    }
    return h * 3600 + m * 60 + s;
  }
  if (parts.length === 2) {
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m) || h < 0 || m < 0 || m >= 60) {
      throw new Error(`Invalid time format: "${timeStr}". Expected "H:MM".`);
    }
    return h * 3600 + m * 60;
  }
  throw new Error(`Invalid time format: "${timeStr}". Expected "H:MM:SS" or "H:MM".`);
}

/**
 * Format total seconds as "H:MM:SS".
 *
 * The total is rounded to whole seconds before it is split up. Rounding each
 * part separately renders 6599.7 s as "1:49:60", because the seconds round to 60
 * without carrying into the minutes — and summing per-kilometre times in
 * floating point lands on values like that constantly.
 */
export function formatTotalTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

/**
 * Calculate elevation gain and loss per km from track points.
 * Returns an array of { gain, loss } for each kilometer.
 */
export function calculateElevationPerKm(
  trackPoints: TrackPoint[],
  totalKm: number,
): { gain: number; loss: number }[] {
  const count = Math.ceil(totalKm);
  if (count <= 0 || trackPoints.length === 0) return [];

  const result: { gain: number; loss: number }[] = [];

  for (let km = 0; km < count; km++) {
    const startDist = km * 1000;
    const endDist = km < count - 1 ? (km + 1) * 1000 : totalKm * 1000;

    // Find points within this km segment
    const segmentPoints: TrackPoint[] = [];
    for (const pt of trackPoints) {
      if (pt.distanceFromStart >= startDist && pt.distanceFromStart <= endDist) {
        segmentPoints.push(pt);
      }
    }

    // Also include interpolated boundary points by finding the nearest points
    // before the start and after the end for continuity
    if (segmentPoints.length === 0) {
      // Find the two points that straddle this segment
      let before: TrackPoint | null = null;
      let after: TrackPoint | null = null;
      for (const pt of trackPoints) {
        if (pt.distanceFromStart <= startDist) before = pt;
        if (pt.distanceFromStart >= endDist && !after) after = pt;
      }
      if (before && after) {
        segmentPoints.push(before, after);
      }
    }

    let gain = 0;
    let loss = 0;
    for (let i = 1; i < segmentPoints.length; i++) {
      const diff = segmentPoints[i].elevation - segmentPoints[i - 1].elevation;
      if (diff > 0) gain += diff;
      else loss += Math.abs(diff);
    }

    result.push({ gain, loss });
  }

  return result;
}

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
