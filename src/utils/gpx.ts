import GpxParser from 'gpxparser';
import type { TrackPoint } from '../types/index.ts';
import { computeCumulativeDistances } from './geo.ts';

export interface GpxWaypoint {
  lat: number;
  lon: number;
  name: string;
  description: string;
}

export interface ParsedGpx {
  trackPoints: TrackPoint[];
  waypoints: GpxWaypoint[];
}

/**
 * Parse a GPX file's XML content and return track points with cumulative
 * distances and any waypoints found in the file.
 */
export function parseGpxFile(content: string): ParsedGpx {
  const gpx = new GpxParser();
  gpx.parse(content);

  // Collect raw points from all tracks / segments
  const rawPoints: { lat: number; lon: number; elevation: number }[] = [];

  for (const track of gpx.tracks) {
    for (const point of track.points) {
      rawPoints.push({
        lat: point.lat,
        lon: point.lon,
        elevation: point.ele ?? 0,
      });
    }
  }

  // Compute cumulative distances
  const cumulativeDistances = computeCumulativeDistances(rawPoints);

  // Build TrackPoint array
  const trackPoints: TrackPoint[] = rawPoints.map((p, i) => ({
    lat: p.lat,
    lon: p.lon,
    elevation: p.elevation,
    distanceFromStart: cumulativeDistances[i],
  }));

  // Extract waypoints
  const waypoints: GpxWaypoint[] = (gpx.waypoints ?? []).map(
    (wp: { lat: number; lon: number; name?: string; desc?: string }) => ({
      lat: wp.lat,
      lon: wp.lon,
      name: wp.name ?? '',
      description: wp.desc ?? '',
    }),
  );

  return { trackPoints, waypoints };
}
