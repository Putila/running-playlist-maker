import type { PaceEntry } from '../../types/index.ts';
import { distanceToTime, type TimeTableEntry } from '../../utils/timing.ts';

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
      markerLabel = endKm.toFixed(1);
      // A 40 m remainder would round to the previous marker; show more detail.
      if (markerLabel === `${entry.kmIndex}.0`) markerLabel = endKm.toFixed(2);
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
