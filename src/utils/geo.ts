import type { TrackPoint } from '../types/index.ts';

const EARTH_RADIUS_METERS = 6_371_000;

/**
 * Compute the great-circle distance between two points using the Haversine formula.
 * Returns distance in meters.
 */
export function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_METERS * c;
}

/**
 * Compute a cumulative distance array from an array of {lat, lon} points.
 * The returned array has the same length as the input; index 0 is always 0.
 */
export function computeCumulativeDistances(
  points: { lat: number; lon: number }[],
): number[] {
  if (points.length === 0) return [];

  const distances: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const seg = haversineDistance(prev.lat, prev.lon, curr.lat, curr.lon);
    distances.push(distances[i - 1] + seg);
  }
  return distances;
}

/**
 * Find the interpolated {lat, lon} at a given distance along a track.
 * If the distance is before the first point, returns the first point.
 * If beyond the last point, returns the last point.
 */
export function interpolateAlongTrack(
  trackPoints: TrackPoint[],
  distance: number,
): { lat: number; lon: number } {
  if (trackPoints.length === 0) {
    throw new Error('Cannot interpolate along an empty track');
  }

  if (distance <= trackPoints[0].distanceFromStart) {
    return { lat: trackPoints[0].lat, lon: trackPoints[0].lon };
  }

  const last = trackPoints[trackPoints.length - 1];
  if (distance >= last.distanceFromStart) {
    return { lat: last.lat, lon: last.lon };
  }

  // Find the segment that contains the target distance
  for (let i = 1; i < trackPoints.length; i++) {
    const prev = trackPoints[i - 1];
    const curr = trackPoints[i];

    if (distance >= prev.distanceFromStart && distance <= curr.distanceFromStart) {
      const segmentLength = curr.distanceFromStart - prev.distanceFromStart;
      if (segmentLength === 0) {
        return { lat: prev.lat, lon: prev.lon };
      }
      const fraction = (distance - prev.distanceFromStart) / segmentLength;
      return {
        lat: prev.lat + fraction * (curr.lat - prev.lat),
        lon: prev.lon + fraction * (curr.lon - prev.lon),
      };
    }
  }

  // Fallback (should not be reached)
  return { lat: last.lat, lon: last.lon };
}

/**
 * Find the track point closest to a given coordinate. Returns its index, its
 * cumulative distance from the start of the route, and how far the coordinate
 * lies from it in meters. The search compares against track vertices only, so
 * the offset is accurate to roughly half the vertex spacing.
 * For an empty track the result is { index: -1, distanceFromStart: 0,
 * offsetMeters: Infinity }.
 */
export function nearestPointOnTrack(
  trackPoints: TrackPoint[],
  lat: number,
  lon: number,
): { index: number; distanceFromStart: number; offsetMeters: number } {
  if (trackPoints.length === 0) {
    return { index: -1, distanceFromStart: 0, offsetMeters: Infinity };
  }

  let bestIndex = 0;
  let bestOffset = Infinity;

  for (let i = 0; i < trackPoints.length; i++) {
    const point = trackPoints[i];
    const offset = haversineDistance(lat, lon, point.lat, point.lon);
    if (offset < bestOffset) {
      bestOffset = offset;
      bestIndex = i;
    }
  }

  return {
    index: bestIndex,
    distanceFromStart: trackPoints[bestIndex].distanceFromStart,
    offsetMeters: bestOffset,
  };
}
