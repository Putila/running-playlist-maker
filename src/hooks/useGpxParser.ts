import { useState, useEffect } from 'react';
import type { TrackPoint } from '../types/index.ts';
import { parseGpxFile, type GpxWaypoint } from '../utils/gpx.ts';

interface UseGpxParserResult {
  trackPoints: TrackPoint[];
  waypoints: GpxWaypoint[];
  loading: boolean;
  error: string | null;
}

export function useGpxParser(input: File | string | null): UseGpxParserResult {
  const [trackPoints, setTrackPoints] = useState<TrackPoint[]>([]);
  const [waypoints, setWaypoints] = useState<GpxWaypoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!input) {
      setTrackPoints([]);
      setWaypoints([]);
      setError(null);
      return;
    }

    // If the input is a raw GPX string, parse it directly
    if (typeof input === 'string') {
      setLoading(true);
      setError(null);
      try {
        const parsed = parseGpxFile(input);
        setTrackPoints(parsed.trackPoints);
        setWaypoints(parsed.waypoints);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to parse GPX string',
        );
        setTrackPoints([]);
        setWaypoints([]);
      } finally {
        setLoading(false);
      }
      return;
    }

    // Input is a File -- read via FileReader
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

    reader.readAsText(input);

    return () => {
      cancelled = true;
    };
  }, [input]);

  return { trackPoints, waypoints, loading, error };
}
