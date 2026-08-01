import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  MapContainer,
  TileLayer,
  Polyline,
  Marker,
  Popup,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { TrackPoint, SongPlacement, KilometerSegment } from '../../types/index.ts';
import type { GpxWaypoint } from '../../utils/gpx.ts';
import { interpolateAlongTrack } from '../../utils/geo.ts';
import { classifyStation, type RaceStation, type StationKind } from '../../utils/raceSchedule.ts';
import { colorForIndex } from '../../utils/songColors.ts';
import { formatDecimal } from '../../utils/locale.ts';
import { useThemeColors } from '../../hooks/useThemeColors.ts';
import './RouteMap.css';

const TILE_ATTRIBUTIONS: Record<string, string> = {
  'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png':
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png':
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
  'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png':
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://opentopomap.org">OpenTopoMap</a>',
};

const DEFAULT_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

interface RouteMapProps {
  trackPoints: TrackPoint[];
  waypoints?: GpxWaypoint[];
  /** Classified stations, used to colour the waypoint pins and label them. */
  stations?: RaceStation[];
  songPlacements?: SongPlacement[];
  segments?: KilometerSegment[];
  tileLayerUrl?: string;
  showTiles?: boolean;
  /**
   * Any value that changes when the container is resized by CSS — Leaflet
   * caches the container size and would otherwise render half a map.
   */
  resizeSignal?: string | number | boolean;
}

/**
 * Keeps the whole route in frame.
 *
 * Leaflet derives a fitBounds zoom from the container's measured size, so a map
 * mounted before the shell's grid has laid out picks a zoom for the wrong box —
 * which is how a 3 km city course ended up rendered across the whole Helsinki
 * archipelago. invalidateSize() alone does not fix that: it corrects the size but
 * keeps the bad zoom. So the container is observed, and every real size change
 * re-measures AND re-fits.
 */
function FitBounds({
  trackPoints,
  signal,
}: {
  trackPoints: TrackPoint[];
  /** Changes when the panel is toggled between inline and fullscreen. */
  signal: string | number | boolean;
}) {
  const map = useMap();

  useEffect(() => {
    if (trackPoints.length < 2) return;

    const bounds = L.latLngBounds(
      trackPoints.map((p) => [p.lat, p.lon] as [number, number]),
    );

    let cancelled = false;
    const container = map.getContainer();

    // The deferred re-fits can outlive the map: switching tabs within a frame or
    // two of mounting tears Leaflet's panes down, and fitBounds on a dead map
    // throws. Check we are still attached before touching it.
    const refit = () => {
      if (cancelled || !container.isConnected) return;
      map.invalidateSize({ animate: false });
      map.fitBounds(bounds, { padding: [24, 24], animate: false });
    };

    refit();
    // Layout can settle a beat later — iOS safe-area padding, font loading.
    const frame = requestAnimationFrame(refit);
    const timer = window.setTimeout(refit, 240);

    // Guarded because jsdom has no ResizeObserver; without this the throw would
    // skip the cleanup below and leave the timers to fire on a torn-down map.
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      let last = `${container.clientWidth}x${container.clientHeight}`;
      observer = new ResizeObserver(() => {
        const next = `${container.clientWidth}x${container.clientHeight}`;
        if (next === last) return;
        last = next;
        refit();
      });
      observer.observe(container);
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [trackPoints, map, signal]);

  return null;
}

/**
 * Get the sub-array of track points between two distances.
 */
function getPointsBetween(
  trackPoints: TrackPoint[],
  startDist: number,
  endDist: number,
): [number, number][] {
  const coords: [number, number][] = [];

  // Add interpolated start point
  const startPt = interpolateAlongTrack(trackPoints, startDist);
  coords.push([startPt.lat, startPt.lon]);

  // Add all actual track points within the range
  for (const p of trackPoints) {
    if (p.distanceFromStart > startDist && p.distanceFromStart < endDist) {
      coords.push([p.lat, p.lon]);
    }
  }

  // Add interpolated end point
  const endPt = interpolateAlongTrack(trackPoints, endDist);
  coords.push([endPt.lat, endPt.lon]);

  return coords;
}

function stationKey(lat: number, lon: number): string {
  return `${lat.toFixed(6)},${lon.toFixed(6)}`;
}

function kmMarkerIcon(kmIndex: number): L.DivIcon {
  return L.divIcon({
    className: 'km-marker-icon',
    html: `<span class="km-marker">${kmIndex}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

/** Unlabelled kilometre: a dot, so the course reads as ticked without clutter. */
function kmTickIcon(): L.DivIcon {
  return L.divIcon({
    className: 'km-marker-icon',
    html: '<span class="km-tick"></span>',
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

function stationMarkerIcon(kind: StationKind): L.DivIcon {
  return L.divIcon({
    className: 'station-marker-icon',
    html: `<span class="station-marker station-marker-${kind}"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

/**
 * The route on a map: the course itself, one coloured stretch per song, a
 * bubble every kilometre and a pin for every aid station. Everything is drawn
 * so it stays legible held at arm's length on a phone.
 */
export default function RouteMap({
  trackPoints,
  waypoints,
  stations,
  songPlacements,
  segments,
  tileLayerUrl,
  showTiles = true,
  resizeSignal,
}: RouteMapProps) {
  const { t } = useTranslation();
  // Leaflet needs real colour values, not custom properties; see useThemeColors.
  const theme = useThemeColors(['accent', 'bg'] as const);

  // Waypoints carry no kind of their own, so pair them with the classified
  // station at the same coordinates and fall back to reading the name.
  const stationsByPosition = useMemo(() => {
    const lookup = new Map<string, RaceStation>();
    for (const station of stations ?? []) {
      lookup.set(stationKey(station.lat, station.lon), station);
    }
    return lookup;
  }, [stations]);

  if (trackPoints.length === 0) {
    return (
      <div className="route-map-empty">
        <p>{t('route.map.empty')}</p>
      </div>
    );
  }

  const routePositions = trackPoints.map(
    (p) => [p.lat, p.lon] as [number, number],
  );

  const center = routePositions[Math.floor(routePositions.length / 2)];

  const activeTileUrl = tileLayerUrl || DEFAULT_TILE_URL;
  const attribution =
    TILE_ATTRIBUTIONS[activeTileUrl] || TILE_ATTRIBUTIONS[DEFAULT_TILE_URL];

  return (
    <MapContainer
      className={`route-map ${showTiles ? '' : 'route-map-plain'}`}
      center={center}
      zoom={13}
      // Leaflet's own +/- is a 30px light-themed target that clashes with the
      // dark shell and duplicates pinch-to-zoom. The panel's own controls sit
      // top-right instead.
      zoomControl={false}
    >
      {showTiles && (
        <TileLayer
          key={activeTileUrl}
          attribution={attribution}
          url={activeTileUrl}
        />
      )}

      <FitBounds trackPoints={trackPoints} signal={resizeSignal ?? 'inline'} />

      {/* Dark casing under the course, so it reads over pale water and busy
          street tiles alike. Skipped when there are no tiles to fight. */}
      {showTiles && (
        <Polyline
          positions={routePositions}
          pathOptions={{
            className: 'route-casing-line',
            color: theme.bg,
            opacity: 0.5,
            weight: 8,
          }}
        />
      )}

      {/* Base route line, shown beneath the song stretches */}
      <Polyline
        positions={routePositions}
        pathOptions={{
          className: `route-base-line ${showTiles ? '' : 'route-base-line-plain'}`,
          color: theme.accent,
          opacity: showTiles ? 0.95 : 0.9,
          weight: showTiles ? 4.5 : 4,
        }}
      />

      {/* Song placement colored segments */}
      {songPlacements?.map((placement, i) => {
        const coords = getPointsBetween(
          trackPoints,
          placement.startDistance,
          placement.endDistance,
        );
        if (coords.length < 2) return null;

        const color = colorForIndex(i);

        return (
          <Polyline
            key={`song-${placement.song.id}-${i}`}
            positions={coords}
            pathOptions={{ color, weight: 5, opacity: 0.85 }}
          >
            <Popup>
              <span className="route-popup-title">{placement.song.name}</span>
              <span className="route-popup-meta">{placement.song.artist}</span>
              <span className="route-popup-meta">
                {formatDecimal(placement.startDistance / 1000, 2)} {t('common.km')}{' '}
                &ndash; {formatDecimal(placement.endDistance / 1000, 2)}{' '}
                {t('common.km')}
              </span>
            </Popup>
          </Polyline>
        );
      })}

      {/* Km markers */}
      {segments?.map((seg) => {
        if (seg.kmIndex === 0) return null;
        const pt = interpolateAlongTrack(trackPoints, seg.startDistance);
        // Numbered bubbles every 5 km plus the last one; a small tick otherwise.
        const isLabelled =
          seg.kmIndex % 5 === 0 || seg.kmIndex === segments.length - 1;
        return (
          <Marker
            key={`km-${seg.kmIndex}`}
            position={[pt.lat, pt.lon]}
            icon={isLabelled ? kmMarkerIcon(seg.kmIndex) : kmTickIcon()}
          >
            <Popup>
              <span className="route-popup-title">
                {t('route.map.kmMarker', { km: seg.kmIndex })}
              </span>
            </Popup>
          </Marker>
        );
      })}

      {/* Waypoints (drinking stations, cheering points, start/finish) */}
      {waypoints?.map((wp, i) => {
        const name = (wp.name ?? '').trim();
        const description = (wp.description ?? '').trim();
        const station = stationsByPosition.get(stationKey(wp.lat, wp.lon));
        const kind = station?.kind ?? classifyStation(name, description);

        return (
          <Marker
            key={`wp-${i}`}
            position={[wp.lat, wp.lon]}
            icon={stationMarkerIcon(kind)}
          >
            <Popup>
              <span className="route-popup-title">
                {name || t('route.stationKind.other')}
              </span>
              {station && (
                <span className="route-popup-meta">
                  {formatDecimal(station.distance / 1000, 1)} {t('common.km')}
                </span>
              )}
              {description && (
                <span className="route-popup-meta">{description}</span>
              )}
            </Popup>
          </Marker>
        );
      })}
    </MapContainer>
  );
}
