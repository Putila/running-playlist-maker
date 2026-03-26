import { useMemo } from 'react';
import type {
  TrackPoint,
  PaceEntry,
  Song,
  KilometerSegment,
  SongPlacement,
} from '../types/index.ts';
import {
  splitIntoKilometerSegments,
  computeSongPlacements,
} from '../utils/songPlacement.ts';

interface UseRacePlanResult {
  segments: KilometerSegment[];
  placements: SongPlacement[];
}

export function useRacePlan(
  trackPoints: TrackPoint[],
  paces: PaceEntry[],
  songs: Song[],
): UseRacePlanResult {
  const segments = useMemo(
    () => splitIntoKilometerSegments(trackPoints),
    [trackPoints],
  );

  const placements = useMemo(
    () => computeSongPlacements(segments, paces, songs, trackPoints),
    [segments, paces, songs, trackPoints],
  );

  return { segments, placements };
}
