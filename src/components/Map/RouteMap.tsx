import { useEffect, useRef } from 'react';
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

// Fix Leaflet default icon issue with bundlers
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

const SONG_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
  '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9',
  '#F8C471', '#82E0AA', '#F1948A', '#AED6F1', '#D2B4DE',
  '#A3E4D7', '#FAD7A0', '#A9CCE3', '#D5F5E3', '#FADBD8',
];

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
  songPlacements?: SongPlacement[];
  segments?: KilometerSegment[];
  tileLayerUrl?: string;
  showTiles?: boolean;
}

/**
 * Sub-component that auto-fits the map bounds to the route.
 */
function FitBounds({ trackPoints }: { trackPoints: TrackPoint[] }) {
  const map = useMap();
  const fitted = useRef(false);

  useEffect(() => {
    if (trackPoints.length < 2) return;

    const bounds = L.latLngBounds(
      trackPoints.map((p) => [p.lat, p.lon] as [number, number]),
    );
    map.fitBounds(bounds, { padding: [30, 30] });
    fitted.current = true;
  }, [trackPoints, map]);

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

export default function RouteMap({
  trackPoints,
  waypoints,
  songPlacements,
  segments,
  tileLayerUrl,
  showTiles = true,
}: RouteMapProps) {
  if (trackPoints.length === 0) {
    return (
      <div className="route-map-empty">
        <p>Upload a GPX file to see the route</p>
      </div>
    );
  }

  const routePositions = trackPoints.map(
    (p) => [p.lat, p.lon] as [number, number],
  );

  const center = routePositions[Math.floor(routePositions.length / 2)];

  const activeTileUrl = tileLayerUrl || DEFAULT_TILE_URL;
  const attribution = TILE_ATTRIBUTIONS[activeTileUrl] || TILE_ATTRIBUTIONS[DEFAULT_TILE_URL];

  return (
    <MapContainer
      center={center}
      zoom={13}
      style={{
        height: '100%',
        width: '100%',
        minHeight: 300,
        background: showTiles ? undefined : '#ffffff',
      }}
    >
      {showTiles && (
        <TileLayer
          key={activeTileUrl}
          attribution={attribution}
          url={activeTileUrl}
        />
      )}

      <FitBounds trackPoints={trackPoints} />

      {/* Base route line (gray, shown beneath song segments) */}
      <Polyline
        positions={routePositions}
        pathOptions={{ color: '#888', weight: 3, opacity: 0.4 }}
      />

      {/* Song placement colored segments */}
      {songPlacements?.map((placement, i) => {
        const coords = getPointsBetween(
          trackPoints,
          placement.startDistance,
          placement.endDistance,
        );
        if (coords.length < 2) return null;

        const color = SONG_COLORS[i % SONG_COLORS.length];

        return (
          <Polyline
            key={`song-${placement.song.id}-${i}`}
            positions={coords}
            pathOptions={{ color, weight: 5, opacity: 0.85 }}
          >
            <Popup>
              <strong>{placement.song.name}</strong>
              <br />
              {placement.song.artist}
              <br />
              {(placement.startDistance / 1000).toFixed(2)} km &ndash;{' '}
              {(placement.endDistance / 1000).toFixed(2)} km
            </Popup>
          </Polyline>
        );
      })}

      {/* Km markers */}
      {segments?.map((seg) => {
        if (seg.kmIndex === 0) return null;
        const pt = interpolateAlongTrack(trackPoints, seg.startDistance);
        return (
          <Marker
            key={`km-${seg.kmIndex}`}
            position={[pt.lat, pt.lon]}
            icon={L.divIcon({
              className: 'km-marker-icon',
              html: `<div style="
                background: #333;
                color: white;
                border-radius: 50%;
                width: 22px;
                height: 22px;
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 11px;
                font-weight: bold;
                border: 2px solid white;
                box-shadow: 0 1px 3px rgba(0,0,0,0.4);
              ">${seg.kmIndex}</div>`,
              iconSize: [22, 22],
              iconAnchor: [11, 11],
            })}
          >
            <Popup>Km {seg.kmIndex}</Popup>
          </Marker>
        );
      })}

      {/* Waypoints (drinking stations, etc.) */}
      {waypoints?.map((wp, i) => (
        <Marker key={`wp-${i}`} position={[wp.lat, wp.lon]}>
          <Popup>
            <strong>{wp.name || 'Waypoint'}</strong>
            {wp.description && (
              <>
                <br />
                {wp.description}
              </>
            )}
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
