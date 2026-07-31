import type {
  KilometerSegment,
  PaceEntry,
  Song,
  SongPlacement,
  TrackPoint,
} from '../types/index.ts';
import { interpolateAlongTrack } from './geo.ts';
import { buildTimeTable, timeToDistance } from './timing.ts';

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
