import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { TrackPoint } from '../../types/index.ts';
import { formatDecimal, formatInteger } from '../../utils/locale.ts';
import './ElevationProfile.css';

interface ElevationProfileProps {
  trackPoints: TrackPoint[];
}

/* The chart is drawn in viewBox user units, so these are not CSS pixels: the
   SVG scales to whatever width the card gives it. The ratio is chosen so the
   profile stays readable at a phone's ~358 px card width. */
const VIEW_WIDTH = 360;
const VIEW_HEIGHT = 132;
const PAD_LEFT = 30;
const PAD_RIGHT = 8;
const PAD_TOP = 10;
const PAD_BOTTOM = 22;
const LABEL_SIZE = 11;

/** One sample per horizontal user unit is more than a phone can show. */
const MAX_SAMPLES = 360;

const ELEVATION_STEPS = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
const DISTANCE_STEPS = [1, 2, 5, 10, 20, 50];

const CHART_WIDTH = VIEW_WIDTH - PAD_LEFT - PAD_RIGHT;
const CHART_HEIGHT = VIEW_HEIGHT - PAD_TOP - PAD_BOTTOM;
const BASELINE_Y = PAD_TOP + CHART_HEIGHT;

interface AxisLabel {
  value: number;
  position: number;
}

interface Chart {
  linePath: string;
  areaPath: string;
  elevationLabels: AxisLabel[];
  distanceLabels: AxisLabel[];
  minElevation: number;
  maxElevation: number;
  totalKm: number;
}

/** Coarsest readable spacing: at most `maxLines` gridlines across the range. */
function pickStep(range: number, steps: number[], maxLines: number): number {
  return steps.find((step) => range / step <= maxLines) ?? steps[steps.length - 1];
}

/** Keep the first and last distance label inside the frame. */
function anchorFor(position: number): 'start' | 'middle' | 'end' {
  if (position < PAD_LEFT + 12) return 'start';
  if (position > VIEW_WIDTH - PAD_RIGHT - 18) return 'end';
  return 'middle';
}

function buildChart(trackPoints: TrackPoint[]): Chart | null {
  if (trackPoints.length < 2) return null;

  const totalDistance = trackPoints[trackPoints.length - 1].distanceFromStart;
  if (totalDistance <= 0) return null;

  let minElevation = Infinity;
  let maxElevation = -Infinity;
  for (const point of trackPoints) {
    if (point.elevation < minElevation) minElevation = point.elevation;
    if (point.elevation > maxElevation) maxElevation = point.elevation;
  }
  if (!Number.isFinite(minElevation) || !Number.isFinite(maxElevation)) return null;

  // A little headroom above and below stops the curve touching the frame.
  const low = Math.floor(minElevation - 5);
  const high = Math.ceil(maxElevation + 5);
  const elevationRange = high - low || 1;

  const toX = (distance: number) =>
    PAD_LEFT + (distance / totalDistance) * CHART_WIDTH;
  const toY = (elevation: number) =>
    BASELINE_Y - ((elevation - low) / elevationRange) * CHART_HEIGHT;

  const step = Math.max(1, Math.ceil(trackPoints.length / MAX_SAMPLES));
  const nodes: string[] = [];
  for (let i = 0; i < trackPoints.length; i += step) {
    const point = trackPoints[i];
    nodes.push(`${toX(point.distanceFromStart).toFixed(2)},${toY(point.elevation).toFixed(2)}`);
  }
  const last = trackPoints[trackPoints.length - 1];
  nodes.push(`${toX(last.distanceFromStart).toFixed(2)},${toY(last.elevation).toFixed(2)}`);

  const linePath = `M ${nodes[0]} ${nodes.slice(1).map((node) => `L ${node}`).join(' ')}`;
  const areaPath = `${linePath} L ${toX(totalDistance).toFixed(2)},${BASELINE_Y} L ${PAD_LEFT},${BASELINE_Y} Z`;

  const elevationStep = pickStep(elevationRange, ELEVATION_STEPS, 4);
  const elevationLabels: AxisLabel[] = [];
  for (
    let value = Math.ceil(low / elevationStep) * elevationStep;
    value <= high;
    value += elevationStep
  ) {
    elevationLabels.push({ value, position: toY(value) });
  }

  const totalKm = totalDistance / 1000;
  const distanceStep = pickStep(totalKm, DISTANCE_STEPS, 6);
  const distanceLabels: AxisLabel[] = [];
  for (let km = 0; km <= totalKm + 0.001; km += distanceStep) {
    distanceLabels.push({ value: km, position: toX(km * 1000) });
  }

  return {
    linePath,
    areaPath,
    elevationLabels,
    distanceLabels,
    minElevation: Math.round(minElevation),
    maxElevation: Math.round(maxElevation),
    totalKm,
  };
}

/**
 * Elevation against distance for the whole route. It exists to answer one
 * question at a glance — where do the hills come — so the axes carry the
 * fewest gridlines that still let you read a height off the curve.
 */
export default function ElevationProfile({ trackPoints }: ElevationProfileProps) {
  const { t } = useTranslation();
  const gradientId = useId();
  const chart = useMemo(() => buildChart(trackPoints), [trackPoints]);

  if (!chart) {
    return (
      <div className="elevation-profile-empty">
        <p>{t('route.elevation.empty')}</p>
      </div>
    );
  }

  return (
    <div className="elevation-profile">
      <svg
        className="elevation-chart"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        width="100%"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={t('route.elevation.chartAria', {
          min: formatInteger(chart.minElevation),
          max: formatInteger(chart.maxElevation),
          km: formatDecimal(chart.totalKm, 1),
        })}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop className="elevation-grad-top" offset="0%" />
            <stop className="elevation-grad-bottom" offset="100%" />
          </linearGradient>
        </defs>

        {chart.elevationLabels.map((label) => (
          <line
            key={`grid-${label.value}`}
            className="elevation-grid"
            x1={PAD_LEFT}
            y1={label.position}
            x2={VIEW_WIDTH - PAD_RIGHT}
            y2={label.position}
          />
        ))}

        <path d={chart.areaPath} fill={`url(#${gradientId})`} />
        <path className="elevation-line" d={chart.linePath} />

        {chart.elevationLabels.map((label) => (
          <text
            key={`elevation-${label.value}`}
            className="elevation-label"
            x={PAD_LEFT - 5}
            y={label.position + LABEL_SIZE / 3}
            textAnchor="end"
            fontSize={LABEL_SIZE}
          >
            {formatInteger(label.value)}
          </text>
        ))}

        {chart.distanceLabels.map((label, index) => (
          <text
            key={`distance-${label.value}`}
            className="elevation-label"
            x={label.position}
            y={VIEW_HEIGHT - 6}
            textAnchor={anchorFor(label.position)}
            fontSize={LABEL_SIZE}
          >
            {formatInteger(label.value)}
            {index === chart.distanceLabels.length - 1 ? ` ${t('common.km')}` : ''}
          </text>
        ))}

        <line
          className="elevation-axis"
          x1={PAD_LEFT}
          y1={PAD_TOP}
          x2={PAD_LEFT}
          y2={BASELINE_Y}
        />
        <line
          className="elevation-axis"
          x1={PAD_LEFT}
          y1={BASELINE_Y}
          x2={VIEW_WIDTH - PAD_RIGHT}
          y2={BASELINE_Y}
        />
      </svg>
    </div>
  );
}
