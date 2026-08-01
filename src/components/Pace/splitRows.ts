import type { PaceEntry } from '../../types/index.ts';
import { distanceToTime, type TimeTableEntry } from '../../utils/timing.ts';
import { formatDecimal } from '../../utils/locale.ts';

/** One kilometer of the plan, ready to render. */
export interface SplitRow {
  kmIndex: number;
  /** 1 for a full kilometer, the remainder of the route for the last one. */
  segmentKm: number;
  paceMinPerKm: number;
  /** Seconds spent inside this kilometer. */
  segmentSeconds: number;
  /** Seconds from the gun to the end of this kilometer. */
  cumulativeSeconds: number;
  isPartial: boolean;
  /** The km marker at the end of this split: '12', or '21.1' for a partial. */
  markerLabel: string;
}

/**
 * Turn the store's pace entries into renderable splits.
 *
 * Times are read out of the race's own time table rather than re-summed here,
 * so the splits screen can never disagree with the finish time in the header —
 * a runner who spots two different numbers for the same race stops trusting
 * both of them.
 */
export function buildSplitRows(
  paces: PaceEntry[],
  planningDistanceKm: number,
  timeTable: TimeTableEntry[],
): SplitRow[] {
  const totalMeters = planningDistanceKm * 1000;
  if (totalMeters <= 0) return [];

  const sorted = [...paces].sort((a, b) => a.kmIndex - b.kmIndex);
  const rows: SplitRow[] = [];

  for (const entry of sorted) {
    const startMeters = Math.min(entry.kmIndex * 1000, totalMeters);
    const endMeters = Math.min((entry.kmIndex + 1) * 1000, totalMeters);
    const segmentKm = (endMeters - startMeters) / 1000;
    // A pace entry past the end of the route contributes nothing to run.
    if (segmentKm <= 0) continue;

    const isPartial = segmentKm < 1;
    let markerLabel = String(entry.kmIndex + 1);
    if (isPartial) {
      const endKm = endMeters / 1000;
      // The rounding decision is made on the raw number rather than on the
      // formatted string: in Finnish the formatted value is "21,4", so
      // comparing it against `${kmIndex}.0` would never match and the extra
      // digit would never appear.
      const roundsToPreviousMarker = Math.round(endKm * 10) / 10 === entry.kmIndex;
      markerLabel = formatDecimal(endKm, roundsToPreviousMarker ? 2 : 1);
    }

    const cumulativeSeconds = distanceToTime(endMeters, timeTable);
    rows.push({
      kmIndex: entry.kmIndex,
      segmentKm,
      paceMinPerKm: entry.paceMinPerKm,
      segmentSeconds: cumulativeSeconds - distanceToTime(startMeters, timeTable),
      cumulativeSeconds,
      isPartial,
      markerLabel,
    });
  }

  return rows;
}
