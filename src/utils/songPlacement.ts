import type {
  KilometerSegment,
  PaceEntry,
  Song,
  SongPlacement,
  TrackPoint,
} from '../types/index.ts';
import { calculateSegmentTime } from './pace.ts';
import { interpolateAlongTrack } from './geo.ts';

/**
 * Split track points into per-kilometer segments.
 */
export function splitIntoKilometerSegments(
  trackPoints: TrackPoint[],
): KilometerSegment[] {
  if (trackPoints.length === 0) return [];

  const totalDistance =
    trackPoints[trackPoints.length - 1].distanceFromStart;
  const totalKm = Math.ceil(totalDistance / 1000);
  const segments: KilometerSegment[] = [];

  for (let km = 0; km < totalKm; km++) {
    const startDist = km * 1000;
    const endDist = Math.min((km + 1) * 1000, totalDistance);

    const points = trackPoints.filter(
      (p) =>
        p.distanceFromStart >= startDist && p.distanceFromStart <= endDist,
    );

    segments.push({
      kmIndex: km,
      startDistance: startDist,
      endDistance: endDist,
      points,
    });
  }

  return segments;
}

/**
 * Build a cumulative time array aligned with kilometer segments.
 * Returns an array of { distance, cumulativeTime } for segment boundaries.
 */
function buildTimeTable(
  segments: KilometerSegment[],
  paces: PaceEntry[],
): { distance: number; cumulativeTime: number }[] {
  const table: { distance: number; cumulativeTime: number }[] = [];
  let cumTime = 0;

  // Start at distance 0
  table.push({ distance: 0, cumulativeTime: 0 });

  for (const seg of segments) {
    const pace = paces.find((p) => p.kmIndex === seg.kmIndex);
    const paceMinPerKm = pace?.paceMinPerKm ?? 5.5; // default pace
    const segDist = seg.endDistance - seg.startDistance;
    const segTime = calculateSegmentTime(segDist, paceMinPerKm);
    cumTime += segTime;
    table.push({ distance: seg.endDistance, cumulativeTime: cumTime });
  }

  return table;
}

/**
 * Given a cumulative time, find the corresponding distance using the time table.
 */
function timeToDistance(
  time: number,
  timeTable: { distance: number; cumulativeTime: number }[],
): number {
  if (time <= 0) return 0;

  const last = timeTable[timeTable.length - 1];
  if (time >= last.cumulativeTime) return last.distance;

  for (let i = 1; i < timeTable.length; i++) {
    const prev = timeTable[i - 1];
    const curr = timeTable[i];

    if (time >= prev.cumulativeTime && time <= curr.cumulativeTime) {
      const timeFraction =
        curr.cumulativeTime === prev.cumulativeTime
          ? 0
          : (time - prev.cumulativeTime) /
            (curr.cumulativeTime - prev.cumulativeTime);
      return prev.distance + timeFraction * (curr.distance - prev.distance);
    }
  }

  return last.distance;
}

/**
 * Compute song placements along the route based on pace and song durations.
 * Songs are placed sequentially in the order given.
 */
export function computeSongPlacements(
  segments: KilometerSegment[],
  paces: PaceEntry[],
  songs: Song[],
  _trackPoints?: TrackPoint[],
): SongPlacement[] {
  if (segments.length === 0 || songs.length === 0) return [];

  // We accept _trackPoints for potential future use (e.g., interpolating lat/lon)
  // but the core placement logic uses segments + paces + time

  const timeTable = buildTimeTable(segments, paces);
  const totalTime = timeTable[timeTable.length - 1].cumulativeTime;
  const placements: SongPlacement[] = [];
  let currentTime = 0;

  for (const song of songs) {
    if (currentTime >= totalTime) break;

    const songDurationSec = song.durationMs / 1000;
    const endTime = Math.min(currentTime + songDurationSec, totalTime);

    const startDistance = timeToDistance(currentTime, timeTable);
    const endDistance = timeToDistance(endTime, timeTable);

    placements.push({
      song,
      startDistance,
      endDistance,
      startTime: currentTime,
      endTime,
    });

    currentTime = endTime;
  }

  return placements;
}

// Re-export interpolateAlongTrack for convenience
export { interpolateAlongTrack };
