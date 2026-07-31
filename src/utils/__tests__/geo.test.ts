import { describe, it, expect } from 'vitest';
import {
  haversineDistance,
  computeCumulativeDistances,
  interpolateAlongTrack,
  nearestPointOnTrack,
} from '../geo.ts';
import type { TrackPoint } from '../../types/index.ts';

// ---------------------------------------------------------------------------
// haversineDistance
// ---------------------------------------------------------------------------

describe('haversineDistance', () => {
  it('returns 0 for the same point', () => {
    expect(haversineDistance(60.1699, 24.9384, 60.1699, 24.9384)).toBe(0);
  });

  it('computes Helsinki to Espoo (~15 km)', () => {
    // Helsinki Railway Station (60.1719, 24.9414) -> Espoo center (60.2055, 24.6559)
    const dist = haversineDistance(60.1719, 24.9414, 60.2055, 24.6559);
    // Straight-line distance is roughly 15-16 km
    expect(dist).toBeGreaterThan(14_000);
    expect(dist).toBeLessThan(17_000);
  });

  it('computes Helsinki to Tampere (~160 km)', () => {
    // Helsinki (60.1699, 24.9384) -> Tampere (61.4978, 23.7610)
    const dist = haversineDistance(60.1699, 24.9384, 61.4978, 23.761);
    expect(dist).toBeGreaterThan(155_000);
    expect(dist).toBeLessThan(165_000);
  });

  it('is symmetric', () => {
    const ab = haversineDistance(60.1699, 24.9384, 61.4978, 23.761);
    const ba = haversineDistance(61.4978, 23.761, 60.1699, 24.9384);
    expect(ab).toBeCloseTo(ba, 6);
  });

  it('handles crossing the equator', () => {
    // A known test: from (0, 0) moving 1 degree of latitude is about 111 km
    const dist = haversineDistance(0, 0, 1, 0);
    expect(dist).toBeGreaterThan(110_000);
    expect(dist).toBeLessThan(112_000);
  });
});

// ---------------------------------------------------------------------------
// computeCumulativeDistances
// ---------------------------------------------------------------------------

describe('computeCumulativeDistances', () => {
  it('returns empty array for empty input', () => {
    expect(computeCumulativeDistances([])).toEqual([]);
  });

  it('returns [0] for a single point', () => {
    expect(computeCumulativeDistances([{ lat: 60, lon: 24 }])).toEqual([0]);
  });

  it('computes cumulative distances for a straight line of points', () => {
    // Three points along the equator, roughly 1 degree apart
    const points = [
      { lat: 0, lon: 0 },
      { lat: 0, lon: 1 },
      { lat: 0, lon: 2 },
    ];

    const distances = computeCumulativeDistances(points);

    expect(distances).toHaveLength(3);
    expect(distances[0]).toBe(0);
    // Each degree of longitude at the equator is ~111 km
    expect(distances[1]).toBeGreaterThan(110_000);
    expect(distances[1]).toBeLessThan(112_000);
    // Second segment should be roughly twice the first
    expect(distances[2]).toBeCloseTo(distances[1] * 2, -2);
  });

  it('cumulative distances are monotonically non-decreasing', () => {
    const points = [
      { lat: 60.17, lon: 24.94 },
      { lat: 60.18, lon: 24.95 },
      { lat: 60.19, lon: 24.96 },
      { lat: 60.20, lon: 24.97 },
    ];

    const distances = computeCumulativeDistances(points);

    for (let i = 1; i < distances.length; i++) {
      expect(distances[i]).toBeGreaterThanOrEqual(distances[i - 1]);
    }
  });
});

// ---------------------------------------------------------------------------
// interpolateAlongTrack
// ---------------------------------------------------------------------------

describe('interpolateAlongTrack', () => {
  const makeTrack = (
    coords: { lat: number; lon: number; dist: number }[],
  ): TrackPoint[] =>
    coords.map((c) => ({
      lat: c.lat,
      lon: c.lon,
      elevation: 0,
      distanceFromStart: c.dist,
    }));

  it('throws on empty track', () => {
    expect(() => interpolateAlongTrack([], 500)).toThrow(
      'Cannot interpolate along an empty track',
    );
  });

  it('returns first point if distance is 0', () => {
    const track = makeTrack([
      { lat: 60.0, lon: 24.0, dist: 0 },
      { lat: 60.1, lon: 24.1, dist: 1000 },
    ]);

    const result = interpolateAlongTrack(track, 0);
    expect(result.lat).toBe(60.0);
    expect(result.lon).toBe(24.0);
  });

  it('returns first point if distance is negative', () => {
    const track = makeTrack([
      { lat: 60.0, lon: 24.0, dist: 0 },
      { lat: 60.1, lon: 24.1, dist: 1000 },
    ]);

    const result = interpolateAlongTrack(track, -100);
    expect(result.lat).toBe(60.0);
    expect(result.lon).toBe(24.0);
  });

  it('returns last point if distance exceeds total', () => {
    const track = makeTrack([
      { lat: 60.0, lon: 24.0, dist: 0 },
      { lat: 60.1, lon: 24.1, dist: 1000 },
    ]);

    const result = interpolateAlongTrack(track, 5000);
    expect(result.lat).toBe(60.1);
    expect(result.lon).toBe(24.1);
  });

  it('interpolates the midpoint of a two-point segment', () => {
    const track = makeTrack([
      { lat: 0.0, lon: 0.0, dist: 0 },
      { lat: 10.0, lon: 10.0, dist: 1000 },
    ]);

    const result = interpolateAlongTrack(track, 500);
    expect(result.lat).toBeCloseTo(5.0, 5);
    expect(result.lon).toBeCloseTo(5.0, 5);
  });

  it('interpolates at 25% along a segment', () => {
    const track = makeTrack([
      { lat: 0.0, lon: 0.0, dist: 0 },
      { lat: 0.0, lon: 0.0, dist: 500 },
      { lat: 4.0, lon: 8.0, dist: 1500 },
    ]);

    // 750 meters is 25% along the second segment (500 to 1500)
    const result = interpolateAlongTrack(track, 750);
    expect(result.lat).toBeCloseTo(1.0, 5);
    expect(result.lon).toBeCloseTo(2.0, 5);
  });

  it('returns exact track point when distance matches exactly', () => {
    const track = makeTrack([
      { lat: 10.0, lon: 20.0, dist: 0 },
      { lat: 30.0, lon: 40.0, dist: 1000 },
      { lat: 50.0, lon: 60.0, dist: 2000 },
    ]);

    const result = interpolateAlongTrack(track, 1000);
    expect(result.lat).toBeCloseTo(30.0, 5);
    expect(result.lon).toBeCloseTo(40.0, 5);
  });

  it('handles zero-length segment gracefully', () => {
    const track = makeTrack([
      { lat: 10.0, lon: 20.0, dist: 0 },
      { lat: 10.0, lon: 20.0, dist: 0 }, // duplicate point
      { lat: 30.0, lon: 40.0, dist: 1000 },
    ]);

    // Distance 0 should return the first point
    const result = interpolateAlongTrack(track, 0);
    expect(result.lat).toBe(10.0);
    expect(result.lon).toBe(20.0);
  });
});

// ---------------------------------------------------------------------------
// nearestPointOnTrack
// ---------------------------------------------------------------------------

describe('nearestPointOnTrack', () => {
  // One meter of latitude in degrees, using the same earth radius as geo.ts.
  const LAT_DEG_PER_METER = 1 / 111_194.9;

  /** A straight north-bound track with a vertex every 1000 m, 0 to 5000 m. */
  const northTrack = (): TrackPoint[] => {
    const coords: { lat: number; lon: number }[] = [];
    for (let i = 0; i <= 5; i++) {
      coords.push({ lat: 60 + i * 1000 * LAT_DEG_PER_METER, lon: 24.94 });
    }
    const distances = computeCumulativeDistances(coords);
    return coords.map((c, i) => ({
      lat: c.lat,
      lon: c.lon,
      elevation: 0,
      distanceFromStart: distances[i],
    }));
  };

  it('reports no match for an empty track', () => {
    expect(nearestPointOnTrack([], 60, 24.94)).toEqual({
      index: -1,
      distanceFromStart: 0,
      offsetMeters: Infinity,
    });
  });

  it('returns the only point of a single-point track', () => {
    const track: TrackPoint[] = [
      { lat: 60, lon: 24.94, elevation: 0, distanceFromStart: 0 },
    ];
    const result = nearestPointOnTrack(track, 60.1, 25);
    expect(result.index).toBe(0);
    expect(result.distanceFromStart).toBe(0);
    expect(result.offsetMeters).toBeGreaterThan(10_000);
  });

  it('returns offset 0 for a coordinate sitting on a vertex', () => {
    const track = northTrack();
    const result = nearestPointOnTrack(track, track[2].lat, track[2].lon);
    expect(result.index).toBe(2);
    expect(result.distanceFromStart).toBeCloseTo(2000, 1);
    expect(result.offsetMeters).toBe(0);
  });

  it('finds the first and last vertices', () => {
    const track = northTrack();
    expect(nearestPointOnTrack(track, track[0].lat, track[0].lon).index).toBe(0);
    const last = nearestPointOnTrack(track, track[5].lat, track[5].lon);
    expect(last.index).toBe(5);
    expect(last.distanceFromStart).toBeCloseTo(5000, 1);
  });

  it('picks the closer of two straddling vertices', () => {
    const track = northTrack();

    // 2600 m along the route is 400 m from the 3000 m vertex.
    const later = nearestPointOnTrack(track, 60 + 2600 * LAT_DEG_PER_METER, 24.94);
    expect(later.index).toBe(3);
    expect(later.offsetMeters).toBeCloseTo(400, 1);

    // 2100 m along the route is 100 m from the 2000 m vertex.
    const earlier = nearestPointOnTrack(track, 60 + 2100 * LAT_DEG_PER_METER, 24.94);
    expect(earlier.index).toBe(2);
    expect(earlier.offsetMeters).toBeCloseTo(100, 1);
  });

  it('measures the perpendicular offset of a coordinate beside the route', () => {
    const track = northTrack();
    // 0.001 degrees of longitude at 60N is roughly 56 m.
    const result = nearestPointOnTrack(track, 60 + 3000 * LAT_DEG_PER_METER, 24.941);
    expect(result.index).toBe(3);
    expect(result.distanceFromStart).toBeCloseTo(3000, 1);
    expect(result.offsetMeters).toBeGreaterThan(50);
    expect(result.offsetMeters).toBeLessThan(60);
  });

  it('reports a large offset for a coordinate nowhere near the route', () => {
    const track = northTrack();
    // Tampere is about 160 km from Helsinki.
    const result = nearestPointOnTrack(track, 61.4978, 23.761);
    expect(result.offsetMeters).toBeGreaterThan(100_000);
    expect(result.index).toBe(5);
  });

  it('resolves a coordinate equidistant from two vertices to one of them', () => {
    const track = northTrack();
    const result = nearestPointOnTrack(track, 60 + 2500 * LAT_DEG_PER_METER, 24.94);
    expect([2, 3]).toContain(result.index);
    expect(result.offsetMeters).toBeCloseTo(500, 1);
  });
});
