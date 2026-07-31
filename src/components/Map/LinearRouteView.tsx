import {
  useId,
  useMemo,
  useState,
  type MouseEvent,
  type ReactElement,
} from 'react';
import type { TrackPoint, SongPlacement, KilometerSegment } from '../../types/index.ts';
import './LinearRouteView.css';

const SONG_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
  '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9',
  '#F8C471', '#82E0AA', '#F1948A', '#AED6F1', '#D2B4DE',
  '#A3E4D7', '#FAD7A0', '#A9CCE3', '#D5F5E3', '#FADBD8',
];

interface LinearRouteViewProps {
  trackPoints: TrackPoint[];
  placements: SongPlacement[];
  totalDistance: number;
  segments?: KilometerSegment[];
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * The route straightened out: one coloured block per song over the elevation
 * curve. Hover shows the detail on a desktop; on a phone a block is tapped,
 * because there is no hover to lean on.
 */
export default function LinearRouteView({
  trackPoints,
  placements,
  totalDistance,
  segments: _segments,
}: LinearRouteViewProps) {
  void _segments; // reserved for future use
  const gradientId = useId();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [pinnedIndex, setPinnedIndex] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Build elevation profile SVG path
  const elevationPath = useMemo(() => {
    if (trackPoints.length < 2 || totalDistance === 0) return '';

    const elevations = trackPoints.map((p) => p.elevation);
    const minElev = Math.min(...elevations);
    const maxElev = Math.max(...elevations);
    const elevRange = maxElev - minElev || 1;

    // Sample at ~200 points for a smooth curve
    const sampleCount = Math.min(trackPoints.length, 200);
    const step = Math.max(1, Math.floor(trackPoints.length / sampleCount));
    const points: string[] = [];

    for (let i = 0; i < trackPoints.length; i += step) {
      const p = trackPoints[i];
      const x = (p.distanceFromStart / totalDistance) * 100;
      const y = 100 - ((p.elevation - minElev) / elevRange) * 80; // 80% of height for elevation
      points.push(`${x},${y}`);
    }

    // Ensure last point is included
    const last = trackPoints[trackPoints.length - 1];
    const lastX = (last.distanceFromStart / totalDistance) * 100;
    const lastY = 100 - ((last.elevation - minElev) / elevRange) * 80;
    points.push(`${lastX},${lastY}`);

    const linePath = `M ${points[0]} ` + points.slice(1).map((pt) => `L ${pt}`).join(' ');
    const areaPath = linePath + ` L ${lastX},100 L 0,100 Z`;

    return areaPath;
  }, [trackPoints, totalDistance]);

  // Generate km markers
  const totalKm = totalDistance / 1000;
  const kmMarkers: number[] = [];
  for (let km = 0; km <= Math.ceil(totalKm); km++) {
    kmMarkers.push(km);
  }

  if (trackPoints.length < 2 || totalDistance === 0) {
    return (
      <div className="linear-route-view linear-route-view-empty">
        <p>Upload a GPX file to see the linear route view</p>
      </div>
    );
  }

  const activeIndex = pinnedIndex ?? hoveredIndex;
  const activePlacement = activeIndex === null ? null : placements[activeIndex] ?? null;

  const moveTooltipTo = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    setTooltipPos({ x: rect.left + rect.width / 2, y: rect.top });
  };

  const handleMouseEnter = (index: number, event: MouseEvent<HTMLElement>) => {
    setHoveredIndex(index);
    moveTooltipTo(event.currentTarget);
  };

  const handleMouseLeave = () => {
    setHoveredIndex(null);
  };

  const handleClick = (index: number, event: MouseEvent<HTMLElement>) => {
    moveTooltipTo(event.currentTarget);
    setPinnedIndex((previous) => (previous === index ? null : index));
  };

  return (
    <div className="linear-route-view">
      {/* Elevation profile backdrop */}
      <div className="linear-elevation-backdrop">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          width="100%"
          height="100%"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop className="linear-elev-grad-top" offset="0%" />
              <stop className="linear-elev-grad-bottom" offset="100%" />
            </linearGradient>
          </defs>
          {elevationPath && (
            <path
              className="linear-elev-path"
              d={elevationPath}
              fill={`url(#${gradientId})`}
              strokeWidth="0.3"
            />
          )}
        </svg>
      </div>

      {/* Song blocks */}
      <div className="linear-song-strip">
        {placements.map((placement, i) => {
          const left = (placement.startDistance / totalDistance) * 100;
          const width =
            ((placement.endDistance - placement.startDistance) / totalDistance) * 100;
          const color = SONG_COLORS[i % SONG_COLORS.length];
          const isActive = activeIndex === i;

          return (
            <button
              type="button"
              key={`${placement.song.id}-${i}`}
              className={`linear-song-block ${isActive ? 'linear-song-block-hovered' : ''}`}
              style={{
                left: `${left}%`,
                width: `${Math.max(width, 0.3)}%`,
                backgroundColor: color,
                borderColor: isActive ? darkenColor(color, 30) : 'transparent',
              }}
              aria-label={`${placement.song.name} by ${placement.song.artist}, from ${(placement.startDistance / 1000).toFixed(1)} to ${(placement.endDistance / 1000).toFixed(1)} km`}
              onMouseEnter={(e) => handleMouseEnter(i, e)}
              onMouseLeave={handleMouseLeave}
              onClick={(e) => handleClick(i, e)}
            >
              {/* Album art thumbnail */}
              {width > 2 && placement.song.albumArt && (
                <img
                  className="linear-song-thumb"
                  src={placement.song.albumArt}
                  alt=""
                  loading="lazy"
                />
              )}
              {/* Song name */}
              {width > 4 && (
                <span className="linear-song-info">
                  <span className="linear-song-name">{placement.song.name}</span>
                  {width > 8 && (
                    <span className="linear-song-artist">{placement.song.artist}</span>
                  )}
                </span>
              )}
            </button>
          );
        })}

        {/* Uncovered gap indicators (subtle) */}
        {placements.length > 0 && (() => {
          const gaps: ReactElement[] = [];
          // Gap before first song
          if (placements[0].startDistance > 0) {
            const w = (placements[0].startDistance / totalDistance) * 100;
            gaps.push(
              <div
                key="gap-start"
                className="linear-song-gap"
                style={{ left: '0%', width: `${w}%` }}
              />,
            );
          }
          // Gaps between songs
          for (let i = 1; i < placements.length; i++) {
            const gapStart = placements[i - 1].endDistance;
            const gapEnd = placements[i].startDistance;
            if (gapEnd > gapStart) {
              const left = (gapStart / totalDistance) * 100;
              const w = ((gapEnd - gapStart) / totalDistance) * 100;
              gaps.push(
                <div
                  key={`gap-${i}`}
                  className="linear-song-gap"
                  style={{ left: `${left}%`, width: `${w}%` }}
                />,
              );
            }
          }
          return gaps;
        })()}
      </div>

      {/* Km markers */}
      <div className="linear-km-strip">
        {kmMarkers.map((km) => {
          const left = ((km * 1000) / totalDistance) * 100;
          if (left > 100) return null;

          return (
            <div
              key={`km-${km}`}
              className="linear-km-marker"
              style={{ left: `${left}%` }}
            >
              <div className="linear-km-tick" />
              <span className="linear-km-label">{km} km</span>
            </div>
          );
        })}
      </div>

      {placements.length === 0 && (
        <p className="linear-route-hint">
          No songs placed yet &mdash; import a playlist to fill the strip
        </p>
      )}

      {/* Tooltip */}
      {activePlacement && (
        <div
          className="linear-tooltip"
          style={{
            left: `${Math.min(Math.max(tooltipPos.x, 120), window.innerWidth - 120)}px`,
            top: `${tooltipPos.y - 8}px`,
          }}
        >
          <div className="linear-tooltip-header">
            {activePlacement.song.albumArt && (
              <img
                className="linear-tooltip-art"
                src={activePlacement.song.albumArt}
                alt=""
              />
            )}
            <div>
              <div className="linear-tooltip-name">{activePlacement.song.name}</div>
              <div className="linear-tooltip-artist">{activePlacement.song.artist}</div>
            </div>
          </div>
          <div className="linear-tooltip-details">
            <span>
              {(activePlacement.startDistance / 1000).toFixed(2)} km &ndash;{' '}
              {(activePlacement.endDistance / 1000).toFixed(2)} km
            </span>
            <span>
              {formatTime(activePlacement.startTime)} &ndash;{' '}
              {formatTime(activePlacement.endTime)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Darken a hex color by a given amount (0-255). */
function darkenColor(hex: string, amount: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  const r = Math.max(0, (num >> 16) - amount);
  const g = Math.max(0, ((num >> 8) & 0x00ff) - amount);
  const b = Math.max(0, (num & 0x0000ff) - amount);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
