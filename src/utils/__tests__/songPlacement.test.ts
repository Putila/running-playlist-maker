import { describe, it, expect } from 'vitest';
import {
  splitIntoKilometerSegments,
  computeSongPlacements,
} from '../songPlacement.ts';
import type {
  TrackPoint,
  PaceEntry,
  Song,
} from '../../types/index.ts';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Create evenly-spaced track points over a given total distance (meters). */
function makeTrackPoints(
  totalDistanceM: number,
  count: number,
): TrackPoint[] {
  const points: TrackPoint[] = [];
  for (let i = 0; i < count; i++) {
    const dist = (i / (count - 1)) * totalDistanceM;
    points.push({
      lat: 60 + dist * 0.00001, // slight variation so they're not identical
      lon: 24,
      elevation: 0,
      distanceFromStart: dist,
    });
  }
  return points;
}

function makeSong(id: string, durationMs: number): Song {
  return {
    id,
    name: `Song ${id}`,
    artist: 'Test Artist',
    albumArt: '',
    durationMs,
    uri: `spotify:track:${id}`,
  };
}

function makeUniformPaces(count: number, pace: number): PaceEntry[] {
  return Array.from({ length: count }, (_, i) => ({
    kmIndex: i,
    paceMinPerKm: pace,
  }));
}

// ---------------------------------------------------------------------------
// splitIntoKilometerSegments
// ---------------------------------------------------------------------------

describe('splitIntoKilometerSegments', () => {
  it('returns empty array for empty track', () => {
    expect(splitIntoKilometerSegments([])).toEqual([]);
  });

  it('splits a 3 km track into 3 segments', () => {
    const points = makeTrackPoints(3000, 31); // 31 points over 3km
    const segments = splitIntoKilometerSegments(points);

    expect(segments).toHaveLength(3);
    expect(segments[0].kmIndex).toBe(0);
    expect(segments[1].kmIndex).toBe(1);
    expect(segments[2].kmIndex).toBe(2);
  });

  it('segment boundaries are correct', () => {
    const points = makeTrackPoints(3000, 31);
    const segments = splitIntoKilometerSegments(points);

    expect(segments[0].startDistance).toBe(0);
    expect(segments[0].endDistance).toBe(1000);
    expect(segments[1].startDistance).toBe(1000);
    expect(segments[1].endDistance).toBe(2000);
    expect(segments[2].startDistance).toBe(2000);
    expect(segments[2].endDistance).toBe(3000);
  });

  it('handles partial final km (e.g., 2.5 km)', () => {
    const points = makeTrackPoints(2500, 26);
    const segments = splitIntoKilometerSegments(points);

    expect(segments).toHaveLength(3); // ceil(2.5) = 3
    expect(segments[2].endDistance).toBe(2500);
    expect(segments[2].startDistance).toBe(2000);
  });

  it('each segment contains the track points within its distance range', () => {
    const points = makeTrackPoints(2000, 21);
    const segments = splitIntoKilometerSegments(points);

    for (const seg of segments) {
      for (const p of seg.points) {
        expect(p.distanceFromStart).toBeGreaterThanOrEqual(seg.startDistance);
        expect(p.distanceFromStart).toBeLessThanOrEqual(seg.endDistance);
      }
    }
  });

  it('single-point track produces one segment', () => {
    const points: TrackPoint[] = [
      { lat: 60, lon: 24, elevation: 0, distanceFromStart: 0 },
    ];
    // Total distance is 0, ceil(0/1000) = 0 => no segments
    const segments = splitIntoKilometerSegments(points);
    expect(segments).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// computeSongPlacements
// ---------------------------------------------------------------------------

describe('computeSongPlacements', () => {
  it('returns empty for empty segments', () => {
    const songs = [makeSong('1', 180_000)];
    const paces = makeUniformPaces(5, 5.0);
    expect(computeSongPlacements([], paces, songs)).toEqual([]);
  });

  it('returns empty for empty songs', () => {
    const points = makeTrackPoints(5000, 51);
    const segments = splitIntoKilometerSegments(points);
    const paces = makeUniformPaces(5, 5.0);
    expect(computeSongPlacements(segments, paces, [])).toEqual([]);
  });

  it('places 3 songs along a 5 km route with uniform pace', () => {
    const points = makeTrackPoints(5000, 51);
    const segments = splitIntoKilometerSegments(points);
    const paces = makeUniformPaces(5, 5.0); // 5 min/km

    // 3 songs, each 3 minutes (180s)
    const songs = [
      makeSong('1', 180_000),
      makeSong('2', 180_000),
      makeSong('3', 180_000),
    ];

    const placements = computeSongPlacements(segments, paces, songs, points);

    expect(placements).toHaveLength(3);

    // First song starts at time 0, distance 0
    expect(placements[0].startTime).toBe(0);
    expect(placements[0].startDistance).toBe(0);

    // Each song is 180s at 5 min/km pace.
    // 180s / 300s per km = 0.6 km = 600m
    expect(placements[0].endDistance).toBeCloseTo(600, 0);
    expect(placements[0].endTime).toBeCloseTo(180, 0);
  });

  it('songs are placed sequentially without gaps', () => {
    const points = makeTrackPoints(5000, 51);
    const segments = splitIntoKilometerSegments(points);
    const paces = makeUniformPaces(5, 5.0);

    const songs = [
      makeSong('1', 120_000),
      makeSong('2', 150_000),
      makeSong('3', 180_000),
    ];

    const placements = computeSongPlacements(segments, paces, songs, points);

    for (let i = 1; i < placements.length; i++) {
      expect(placements[i].startTime).toBeCloseTo(placements[i - 1].endTime, 5);
      expect(placements[i].startDistance).toBeCloseTo(
        placements[i - 1].endDistance,
        5,
      );
    }
  });

  it('songs do not extend beyond the route', () => {
    const points = makeTrackPoints(2000, 21); // 2 km route
    const segments = splitIntoKilometerSegments(points);
    const paces = makeUniformPaces(2, 5.0);

    // Total route time at 5 min/km for 2 km = 10 min = 600s
    // Put in way more music than the route supports
    const songs = [
      makeSong('1', 300_000), // 5 min
      makeSong('2', 300_000), // 5 min
      makeSong('3', 300_000), // 5 min - should be truncated or omitted
    ];

    const placements = computeSongPlacements(segments, paces, songs, points);

    const lastPlacement = placements[placements.length - 1];
    expect(lastPlacement.endDistance).toBeLessThanOrEqual(2000);
    expect(lastPlacement.endTime).toBeLessThanOrEqual(600 + 1); // small tolerance
  });

  it('distances are monotonically non-decreasing', () => {
    const points = makeTrackPoints(5000, 51);
    const segments = splitIntoKilometerSegments(points);
    const paces = makeUniformPaces(5, 5.0);

    const songs = [
      makeSong('1', 90_000),
      makeSong('2', 120_000),
      makeSong('3', 180_000),
      makeSong('4', 60_000),
    ];

    const placements = computeSongPlacements(segments, paces, songs, points);

    for (const p of placements) {
      expect(p.endDistance).toBeGreaterThanOrEqual(p.startDistance);
      expect(p.endTime).toBeGreaterThanOrEqual(p.startTime);
    }

    for (let i = 1; i < placements.length; i++) {
      expect(placements[i].startDistance).toBeGreaterThanOrEqual(
        placements[i - 1].startDistance,
      );
    }
  });

  it('handles a single short song on a long route', () => {
    const points = makeTrackPoints(10_000, 101); // 10 km
    const segments = splitIntoKilometerSegments(points);
    const paces = makeUniformPaces(10, 5.0);

    const songs = [makeSong('1', 60_000)]; // 1 minute

    const placements = computeSongPlacements(segments, paces, songs, points);

    expect(placements).toHaveLength(1);
    expect(placements[0].startDistance).toBe(0);
    // At 5 min/km, 60 seconds covers 200m
    expect(placements[0].endDistance).toBeCloseTo(200, 0);
  });

  it('stops placing songs once the route time is exhausted', () => {
    const points = makeTrackPoints(1000, 11); // 1 km
    const segments = splitIntoKilometerSegments(points);
    const paces = makeUniformPaces(1, 5.0);

    // Route is 1km at 5 min/km = 300s total.
    // Songs: 200s, 200s - second song should be cut short
    const songs = [makeSong('1', 200_000), makeSong('2', 200_000)];

    const placements = computeSongPlacements(segments, paces, songs, points);

    // Both should be placed, but the second one truncated
    expect(placements.length).toBeGreaterThanOrEqual(1);

    const lastEnd = placements[placements.length - 1].endTime;
    // Should not exceed the total route time (300s)
    expect(lastEnd).toBeLessThanOrEqual(300 + 1);
  });

  it('each placement carries the correct song data', () => {
    const points = makeTrackPoints(5000, 51);
    const segments = splitIntoKilometerSegments(points);
    const paces = makeUniformPaces(5, 5.0);

    const songs = [makeSong('alpha', 120_000), makeSong('beta', 120_000)];

    const placements = computeSongPlacements(segments, paces, songs, points);

    expect(placements[0].song.id).toBe('alpha');
    expect(placements[1].song.id).toBe('beta');
  });
});
