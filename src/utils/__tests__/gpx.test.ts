import { describe, it, expect } from 'vitest';
import { parseGpxFile } from '../gpx.ts';

const MINIMAL_GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test"
     xmlns="http://www.topografix.com/GPX/1/1">
  <wpt lat="60.1700" lon="24.9400">
    <name>Start</name>
    <desc>Start of the route</desc>
  </wpt>
  <trk>
    <name>Test Track</name>
    <trkseg>
      <trkpt lat="60.1700" lon="24.9400">
        <ele>10</ele>
      </trkpt>
      <trkpt lat="60.1710" lon="24.9410">
        <ele>12</ele>
      </trkpt>
      <trkpt lat="60.1720" lon="24.9420">
        <ele>15</ele>
      </trkpt>
      <trkpt lat="60.1730" lon="24.9430">
        <ele>11</ele>
      </trkpt>
    </trkseg>
  </trk>
</gpx>`;

describe('parseGpxFile', () => {
  it('extracts all track points', () => {
    const result = parseGpxFile(MINIMAL_GPX);
    expect(result.trackPoints).toHaveLength(4);
  });

  it('track points have correct coordinates', () => {
    const result = parseGpxFile(MINIMAL_GPX);
    const first = result.trackPoints[0];
    expect(first.lat).toBeCloseTo(60.17, 4);
    expect(first.lon).toBeCloseTo(24.94, 4);
  });

  it('track points have elevation values', () => {
    const result = parseGpxFile(MINIMAL_GPX);
    expect(result.trackPoints[0].elevation).toBe(10);
    expect(result.trackPoints[1].elevation).toBe(12);
    expect(result.trackPoints[2].elevation).toBe(15);
    expect(result.trackPoints[3].elevation).toBe(11);
  });

  it('first track point has distanceFromStart = 0', () => {
    const result = parseGpxFile(MINIMAL_GPX);
    expect(result.trackPoints[0].distanceFromStart).toBe(0);
  });

  it('cumulative distances are monotonically increasing', () => {
    const result = parseGpxFile(MINIMAL_GPX);
    for (let i = 1; i < result.trackPoints.length; i++) {
      expect(result.trackPoints[i].distanceFromStart).toBeGreaterThan(
        result.trackPoints[i - 1].distanceFromStart,
      );
    }
  });

  it('cumulative distances are reasonable for nearby points', () => {
    const result = parseGpxFile(MINIMAL_GPX);
    const totalDistance =
      result.trackPoints[result.trackPoints.length - 1].distanceFromStart;
    // Points are about 0.001 degrees apart; at 60N latitude that's roughly
    // ~130m between consecutive points, so total should be roughly 300-500m
    expect(totalDistance).toBeGreaterThan(200);
    expect(totalDistance).toBeLessThan(1000);
  });

  it('extracts waypoints', () => {
    const result = parseGpxFile(MINIMAL_GPX);
    expect(result.waypoints).toHaveLength(1);
    expect(result.waypoints[0].name).toBe('Start');
    expect(result.waypoints[0].description).toBe('Start of the route');
    expect(result.waypoints[0].lat).toBeCloseTo(60.17, 4);
    expect(result.waypoints[0].lon).toBeCloseTo(24.94, 4);
  });

  it('handles GPX with no waypoints', () => {
    const gpxNoWaypoints = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test"
     xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>Simple Track</name>
    <trkseg>
      <trkpt lat="60.17" lon="24.94"><ele>10</ele></trkpt>
      <trkpt lat="60.18" lon="24.95"><ele>20</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

    const result = parseGpxFile(gpxNoWaypoints);
    expect(result.trackPoints).toHaveLength(2);
    expect(result.waypoints).toHaveLength(0);
  });

  it('handles GPX with multiple waypoints', () => {
    const gpxMultiWp = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test"
     xmlns="http://www.topografix.com/GPX/1/1">
  <wpt lat="60.17" lon="24.94">
    <name>A</name>
  </wpt>
  <wpt lat="60.18" lon="24.95">
    <name>B</name>
  </wpt>
  <trk>
    <trkseg>
      <trkpt lat="60.17" lon="24.94"><ele>0</ele></trkpt>
      <trkpt lat="60.18" lon="24.95"><ele>0</ele></trkpt>
    </trkseg>
  </trk>
</gpx>`;

    const result = parseGpxFile(gpxMultiWp);
    expect(result.waypoints).toHaveLength(2);
    expect(result.waypoints[0].name).toBe('A');
    expect(result.waypoints[1].name).toBe('B');
  });
});
