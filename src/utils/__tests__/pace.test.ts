import { describe, it, expect } from 'vitest';
import {
  formatPace,
  parsePace,
  calculateSegmentTime,
  generateDefaultPaces,
  parseTime,
  formatTotalTime,
  calculateElevationPerKm,
} from '../pace.ts';
import type { TrackPoint } from '../../types/index.ts';

// ---------------------------------------------------------------------------
// formatPace
// ---------------------------------------------------------------------------

describe('formatPace', () => {
  it('formats whole minutes', () => {
    expect(formatPace(5.0)).toBe('5:00');
  });

  it('formats half minute', () => {
    expect(formatPace(5.5)).toBe('5:30');
  });

  it('formats quarter minute', () => {
    expect(formatPace(4.25)).toBe('4:15');
  });

  it('formats single-digit seconds with leading zero', () => {
    // 4 + 5/60 = 4.0833...
    expect(formatPace(4 + 5 / 60)).toBe('4:05');
  });

  it('formats 6:00 pace', () => {
    expect(formatPace(6.0)).toBe('6:00');
  });

  it('formats 3:45 pace', () => {
    expect(formatPace(3.75)).toBe('3:45');
  });

  it('handles rounding seconds to 60 by incrementing minutes', () => {
    // 4.999... should round seconds to 60, so result should be "5:00"
    // 4 + 59.5/60 = 4.99166... rounds seconds to 60
    expect(formatPace(4 + 59.5 / 60)).toBe('5:00');
  });
});

// ---------------------------------------------------------------------------
// parsePace
// ---------------------------------------------------------------------------

describe('parsePace', () => {
  it('parses "5:00" to 5.0', () => {
    expect(parsePace('5:00')).toBe(5.0);
  });

  it('parses "5:30" to 5.5', () => {
    expect(parsePace('5:30')).toBe(5.5);
  });

  it('parses "4:15" to 4.25', () => {
    expect(parsePace('4:15')).toBe(4.25);
  });

  it('parses "4:05" correctly', () => {
    expect(parsePace('4:05')).toBeCloseTo(4 + 5 / 60, 10);
  });

  it('parses "3:45" to 3.75', () => {
    expect(parsePace('3:45')).toBe(3.75);
  });

  it('throws on invalid format (no colon)', () => {
    expect(() => parsePace('530')).toThrow('Invalid pace format');
  });

  it('throws on too many colons', () => {
    expect(() => parsePace('5:30:00')).toThrow('Invalid pace format');
  });

  it('throws on negative seconds', () => {
    expect(() => parsePace('5:-1')).toThrow('Invalid pace format');
  });

  it('throws on seconds >= 60', () => {
    expect(() => parsePace('5:60')).toThrow('Invalid pace format');
  });

  it('throws on non-numeric values', () => {
    expect(() => parsePace('a:bc')).toThrow('Invalid pace format');
  });
});

// ---------------------------------------------------------------------------
// roundtrip: formatPace <-> parsePace
// ---------------------------------------------------------------------------

describe('formatPace / parsePace roundtrip', () => {
  const cases = [5.0, 5.5, 4.25, 3.75, 6.0];

  for (const pace of cases) {
    it(`roundtrips ${pace}`, () => {
      expect(parsePace(formatPace(pace))).toBeCloseTo(pace, 10);
    });
  }
});

// ---------------------------------------------------------------------------
// calculateSegmentTime
// ---------------------------------------------------------------------------

describe('calculateSegmentTime', () => {
  it('calculates time for 1 km at 5:00/km pace', () => {
    // 1000m at 5 min/km = 5 minutes = 300 seconds
    expect(calculateSegmentTime(1000, 5.0)).toBe(300);
  });

  it('calculates time for 500m at 5:00/km pace', () => {
    // 500m at 5 min/km = 2.5 minutes = 150 seconds
    expect(calculateSegmentTime(500, 5.0)).toBe(150);
  });

  it('calculates time for 1 km at 6:00/km pace', () => {
    expect(calculateSegmentTime(1000, 6.0)).toBe(360);
  });

  it('returns 0 for 0 distance', () => {
    expect(calculateSegmentTime(0, 5.0)).toBe(0);
  });

  it('handles a full marathon distance at even pace', () => {
    // 42195m at 5 min/km
    const time = calculateSegmentTime(42195, 5.0);
    // Expected: 42.195 * 5 * 60 = 12658.5 seconds = ~3h 30m 58.5s
    expect(time).toBeCloseTo(12658.5, 5);
  });
});

// ---------------------------------------------------------------------------
// generateDefaultPaces
// ---------------------------------------------------------------------------

describe('generateDefaultPaces', () => {
  it('generates pace entries for a 5 km route', () => {
    const paces = generateDefaultPaces(5, 5.5);

    expect(paces).toHaveLength(5);
    expect(paces[0]).toEqual({ kmIndex: 0, paceMinPerKm: 5.5 });
    expect(paces[4]).toEqual({ kmIndex: 4, paceMinPerKm: 5.5 });
  });

  it('rounds up for partial km (e.g., 5.3 km -> 6 entries)', () => {
    const paces = generateDefaultPaces(5.3, 5.0);
    expect(paces).toHaveLength(6);
  });

  it('returns empty array for 0 distance', () => {
    expect(generateDefaultPaces(0, 5.0)).toEqual([]);
  });

  it('returns empty array for negative distance', () => {
    expect(generateDefaultPaces(-1, 5.0)).toEqual([]);
  });

  it('generates single entry for sub-1km distance', () => {
    const paces = generateDefaultPaces(0.5, 5.0);
    expect(paces).toHaveLength(1);
    expect(paces[0]).toEqual({ kmIndex: 0, paceMinPerKm: 5.0 });
  });

  it('all entries have sequential kmIndex values', () => {
    const paces = generateDefaultPaces(10, 4.5);
    for (let i = 0; i < paces.length; i++) {
      expect(paces[i].kmIndex).toBe(i);
    }
  });
});

// ---------------------------------------------------------------------------
// parseTime
// ---------------------------------------------------------------------------

describe('parseTime', () => {
  it('parses "1:30:00" to 5400 seconds', () => {
    expect(parseTime('1:30:00')).toBe(5400);
  });

  it('parses "2:00" to 7200 seconds', () => {
    expect(parseTime('2:00')).toBe(7200);
  });

  it('parses "0:45:30" to 2730 seconds', () => {
    expect(parseTime('0:45:30')).toBe(2730);
  });

  it('parses "3:30:00" to 12600 seconds', () => {
    expect(parseTime('3:30:00')).toBe(12600);
  });

  it('parses "1:00" to 3600 seconds', () => {
    expect(parseTime('1:00')).toBe(3600);
  });

  it('throws on invalid format (no colon)', () => {
    expect(() => parseTime('12345')).toThrow('Invalid time format');
  });

  it('throws on too many colons', () => {
    expect(() => parseTime('1:2:3:4')).toThrow('Invalid time format');
  });

  it('throws on non-numeric values', () => {
    expect(() => parseTime('a:bc:de')).toThrow('Invalid time format');
  });

  it('throws on seconds >= 60 in H:MM:SS format', () => {
    expect(() => parseTime('1:30:60')).toThrow('Invalid time format');
  });

  it('throws on minutes >= 60 in H:MM:SS format', () => {
    expect(() => parseTime('1:60:00')).toThrow('Invalid time format');
  });

  it('throws on minutes >= 60 in H:MM format', () => {
    expect(() => parseTime('1:60')).toThrow('Invalid time format');
  });
});

// ---------------------------------------------------------------------------
// formatTotalTime
// ---------------------------------------------------------------------------

describe('formatTotalTime', () => {
  it('formats 5400 seconds as "1:30:00"', () => {
    expect(formatTotalTime(5400)).toBe('1:30:00');
  });

  it('formats 7200 seconds as "2:00:00"', () => {
    expect(formatTotalTime(7200)).toBe('2:00:00');
  });

  it('formats 0 seconds as "0:00:00"', () => {
    expect(formatTotalTime(0)).toBe('0:00:00');
  });

  it('formats 3661 seconds as "1:01:01"', () => {
    expect(formatTotalTime(3661)).toBe('1:01:01');
  });

  it('formats 12600 seconds as "3:30:00"', () => {
    expect(formatTotalTime(12600)).toBe('3:30:00');
  });

  it('carries a rounded-up second into the minutes instead of printing :60', () => {
    // Summing per-kilometre times in floating point lands here constantly, and
    // rounding the parts separately used to render "1:49:60".
    expect(formatTotalTime(6599.7)).toBe('1:50:00');
    expect(formatTotalTime(59.6)).toBe('0:01:00');
    expect(formatTotalTime(3599.99)).toBe('1:00:00');
    expect(formatTotalTime(6749.5)).toBe('1:52:30');
  });

  it('never prints a negative clock', () => {
    expect(formatTotalTime(-5)).toBe('0:00:00');
  });
});

// ---------------------------------------------------------------------------
// calculateElevationPerKm
// ---------------------------------------------------------------------------

describe('calculateElevationPerKm', () => {
  it('returns empty array for empty track points', () => {
    expect(calculateElevationPerKm([], 5)).toEqual([]);
  });

  it('returns empty array for 0 km', () => {
    const points: TrackPoint[] = [
      { lat: 0, lon: 0, elevation: 100, distanceFromStart: 0 },
    ];
    expect(calculateElevationPerKm(points, 0)).toEqual([]);
  });

  it('returns correct gain/loss for simple uphill and downhill', () => {
    const points: TrackPoint[] = [
      { lat: 0, lon: 0, elevation: 100, distanceFromStart: 0 },
      { lat: 0, lon: 0, elevation: 150, distanceFromStart: 500 },
      { lat: 0, lon: 0, elevation: 200, distanceFromStart: 1000 },
      { lat: 0, lon: 0, elevation: 180, distanceFromStart: 1500 },
      { lat: 0, lon: 0, elevation: 150, distanceFromStart: 2000 },
    ];

    const result = calculateElevationPerKm(points, 2);
    expect(result).toHaveLength(2);

    // First km: 100 -> 150 -> 200 = +100m gain, 0m loss
    expect(result[0].gain).toBeCloseTo(100, 5);
    expect(result[0].loss).toBeCloseTo(0, 5);

    // Second km: 200 -> 180 -> 150 = 0m gain, 50m loss
    expect(result[1].gain).toBeCloseTo(0, 5);
    expect(result[1].loss).toBeCloseTo(50, 5);
  });

  it('handles partial last km', () => {
    const points: TrackPoint[] = [
      { lat: 0, lon: 0, elevation: 100, distanceFromStart: 0 },
      { lat: 0, lon: 0, elevation: 120, distanceFromStart: 500 },
      { lat: 0, lon: 0, elevation: 140, distanceFromStart: 1000 },
      { lat: 0, lon: 0, elevation: 130, distanceFromStart: 1500 },
    ];

    const result = calculateElevationPerKm(points, 1.5);
    expect(result).toHaveLength(2); // ceil(1.5) = 2 segments
  });
});
