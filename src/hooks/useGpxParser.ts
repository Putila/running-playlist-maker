import { useState, useEffect } from 'react';
import type { TrackPoint } from '../types/index.ts';
import { parseGpxFile, type GpxWaypoint } from '../utils/gpx.ts';

interface UseGpxParserResult {
  trackPoints: TrackPoint[];
  waypoints: GpxWaypoint[];
  loading: boolean;
  error: string | null;
}

export function useGpxParser(file: File | null): UseGpxParserResult {
  const [trackPoints, setTrackPoints] = useState<TrackPoint[]>([]);
  const [waypoints, setWaypoints] = useState<GpxWaypoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setTrackPoints([]);
      setWaypoints([]);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const reader = new FileReader();

    reader.onload = (event) => {
      if (cancelled) return;

      try {
        const content = event.target?.result as string;
        const parsed = parseGpxFile(content);
        setTrackPoints(parsed.trackPoints);
        setWaypoints(parsed.waypoints);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to parse GPX file',
        );
        setTrackPoints([]);
        setWaypoints([]);
      } finally {
        setLoading(false);
      }
    };

    reader.onerror = () => {
      if (cancelled) return;
      setError('Failed to read file');
      setLoading(false);
    };

    reader.readAsText(file);

    return () => {
      cancelled = true;
    };
  }, [file]);

  return { trackPoints, waypoints, loading, error };
}
