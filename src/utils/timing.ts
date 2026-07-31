import type { KilometerSegment, PaceEntry } from '../types/index.ts';
import { calculateSegmentTime } from './pace.ts';

/**
 * A single boundary in the race's distance/time curve. Entries are ordered by
 * ascending distance, and always start at `{ distance: 0, cumulativeTime: 0 }`.
 */
export interface TimeTableEntry {
  distance: number; // meters from start
  cumulativeTime: number; // seconds from race start
}

const DEFAULT_PACE_MIN_PER_KM = 5.5;

/**
 * Build the distance/time curve for a race from its kilometer segments and the
 * pace planned for each one. Kilometers without an explicit pace entry fall
 * back to a 5:30/km default so a partially-filled plan still produces times.
 */
export function buildTimeTable(
  segments: KilometerSegment[],
  paces: PaceEntry[],
): TimeTableEntry[] {
  const table: TimeTableEntry[] = [{ distance: 0, cumulativeTime: 0 }];
  let cumulativeTime = 0;

  for (const segment of segments) {
    const pace = paces.find((p) => p.kmIndex === segment.kmIndex);
    const paceMinPerKm = pace?.paceMinPerKm ?? DEFAULT_PACE_MIN_PER_KM;
    const segmentDistance = segment.endDistance - segment.startDistance;
    cumulativeTime += calculateSegmentTime(segmentDistance, paceMinPerKm);
    table.push({ distance: segment.endDistance, cumulativeTime });
  }

  return table;
}

/**
 * Build the distance/time curve straight from pace entries, without needing
 * parsed track points. Each entry covers one full kilometer except the last,
 * which covers whatever remains of `totalDistanceKm`.
 */
export function buildTimeTableFromPaces(
  paces: PaceEntry[],
  totalDistanceKm: number,
): TimeTableEntry[] {
  const table: TimeTableEntry[] = [{ distance: 0, cumulativeTime: 0 }];
  if (paces.length === 0 || totalDistanceKm <= 0) return table;

  const sorted = [...paces].sort((a, b) => a.kmIndex - b.kmIndex);
  let cumulativeTime = 0;

  for (let i = 0; i < sorted.length; i++) {
    const startKm = i;
    if (startKm >= totalDistanceKm) break;
    const endKm = Math.min(startKm + 1, totalDistanceKm);
    const segmentDistance = (endKm - startKm) * 1000;
    cumulativeTime += calculateSegmentTime(segmentDistance, sorted[i].paceMinPerKm);
    table.push({ distance: endKm * 1000, cumulativeTime });
  }

  return table;
}

/**
 * Interpolate the elapsed race time (seconds) at a given distance (meters).
 * Distances outside the table clamp to its first/last entry.
 */
export function distanceToTime(distance: number, table: TimeTableEntry[]): number {
  if (table.length === 0) return 0;
  if (distance <= 0) return 0;

  const last = table[table.length - 1];
  if (distance >= last.distance) return last.cumulativeTime;

  for (let i = 1; i < table.length; i++) {
    const prev = table[i - 1];
    const curr = table[i];
    if (distance >= prev.distance && distance <= curr.distance) {
      const span = curr.distance - prev.distance;
      if (span === 0) return prev.cumulativeTime;
      const fraction = (distance - prev.distance) / span;
      return (
        prev.cumulativeTime + fraction * (curr.cumulativeTime - prev.cumulativeTime)
      );
    }
  }

  return last.cumulativeTime;
}

/**
 * Interpolate the distance (meters) reached at a given elapsed time (seconds).
 * Times outside the table clamp to its first/last entry.
 */
export function timeToDistance(time: number, table: TimeTableEntry[]): number {
  if (table.length === 0) return 0;
  if (time <= 0) return 0;

  const last = table[table.length - 1];
  if (time >= last.cumulativeTime) return last.distance;

  for (let i = 1; i < table.length; i++) {
    const prev = table[i - 1];
    const curr = table[i];
    if (time >= prev.cumulativeTime && time <= curr.cumulativeTime) {
      const span = curr.cumulativeTime - prev.cumulativeTime;
      if (span === 0) return prev.distance;
      const fraction = (time - prev.cumulativeTime) / span;
      return prev.distance + fraction * (curr.distance - prev.distance);
    }
  }

  return last.distance;
}

/**
 * Total planned race time in seconds for a distance/time curve.
 */
export function totalTimeFromTable(table: TimeTableEntry[]): number {
  if (table.length === 0) return 0;
  return table[table.length - 1].cumulativeTime;
}

/**
 * Total planned race time in seconds for a set of pace entries covering
 * `totalDistanceKm`. The final entry is weighted by the partial kilometer.
 */
export function totalTimeFromPaces(
  paces: PaceEntry[],
  totalDistanceKm: number,
): number {
  return totalTimeFromTable(buildTimeTableFromPaces(paces, totalDistanceKm));
}
