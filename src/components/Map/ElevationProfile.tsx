import type { TrackPoint } from '../../types/index.ts';

interface ElevationProfileProps {
  trackPoints: TrackPoint[];
}

export default function ElevationProfile({ trackPoints }: ElevationProfileProps) {
  if (trackPoints.length < 2) {
    return (
      <div className="elevation-profile-empty">
        <p>No elevation data available</p>
      </div>
    );
  }

  const width = 800;
  const height = 150;
  const paddingLeft = 45;
  const paddingRight = 10;
  const paddingTop = 10;
  const paddingBottom = 30;

  const chartWidth = width - paddingLeft - paddingRight;
  const chartHeight = height - paddingTop - paddingBottom;

  const totalDistance = trackPoints[trackPoints.length - 1].distanceFromStart;
  const elevations = trackPoints.map((p) => p.elevation);
  const minElevation = Math.floor(Math.min(...elevations) - 5);
  const maxElevation = Math.ceil(Math.max(...elevations) + 5);
  const elevRange = maxElevation - minElevation || 1;

  const toX = (dist: number) =>
    paddingLeft + (dist / totalDistance) * chartWidth;
  const toY = (elev: number) =>
    paddingTop + chartHeight - ((elev - minElevation) / elevRange) * chartHeight;

  // Build the area path
  const points = trackPoints.map(
    (p) => `${toX(p.distanceFromStart)},${toY(p.elevation)}`,
  );
  const areaPath = [
    `M ${toX(0)},${toY(trackPoints[0].elevation)}`,
    ...points.slice(1).map((pt) => `L ${pt}`),
    `L ${toX(totalDistance)},${paddingTop + chartHeight}`,
    `L ${paddingLeft},${paddingTop + chartHeight}`,
    'Z',
  ].join(' ');

  const linePath = [
    `M ${points[0]}`,
    ...points.slice(1).map((pt) => `L ${pt}`),
  ].join(' ');

  // Distance axis labels (every km)
  const totalKm = totalDistance / 1000;
  const kmStep = totalKm <= 10 ? 1 : totalKm <= 30 ? 2 : 5;
  const distLabels: number[] = [];
  for (let km = 0; km <= totalKm; km += kmStep) {
    distLabels.push(km);
  }

  // Elevation axis labels
  const elevStep =
    elevRange <= 50 ? 10 : elevRange <= 200 ? 25 : elevRange <= 500 ? 50 : 100;
  const elevLabels: number[] = [];
  for (
    let e = Math.ceil(minElevation / elevStep) * elevStep;
    e <= maxElevation;
    e += elevStep
  ) {
    elevLabels.push(e);
  }

  return (
    <div className="elevation-profile">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        preserveAspectRatio="xMidYMid meet"
        style={{ display: 'block' }}
      >
        {/* Gradient definition */}
        <defs>
          <linearGradient id="elevGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#45B7D1" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#45B7D1" stopOpacity="0.1" />
          </linearGradient>
        </defs>

        {/* Grid lines */}
        {elevLabels.map((e) => (
          <line
            key={`grid-${e}`}
            x1={paddingLeft}
            y1={toY(e)}
            x2={width - paddingRight}
            y2={toY(e)}
            stroke="#e0e0e0"
            strokeWidth="0.5"
          />
        ))}

        {/* Filled area */}
        <path d={areaPath} fill="url(#elevGradient)" />

        {/* Line */}
        <path
          d={linePath}
          fill="none"
          stroke="#45B7D1"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* Y-axis labels */}
        {elevLabels.map((e) => (
          <text
            key={`elev-label-${e}`}
            x={paddingLeft - 5}
            y={toY(e) + 3}
            textAnchor="end"
            fontSize="9"
            fill="#888"
          >
            {e}m
          </text>
        ))}

        {/* X-axis labels */}
        {distLabels.map((km) => (
          <text
            key={`dist-label-${km}`}
            x={toX(km * 1000)}
            y={height - 5}
            textAnchor="middle"
            fontSize="9"
            fill="#888"
          >
            {km}km
          </text>
        ))}

        {/* Axes */}
        <line
          x1={paddingLeft}
          y1={paddingTop}
          x2={paddingLeft}
          y2={paddingTop + chartHeight}
          stroke="#ccc"
          strokeWidth="1"
        />
        <line
          x1={paddingLeft}
          y1={paddingTop + chartHeight}
          x2={width - paddingRight}
          y2={paddingTop + chartHeight}
          stroke="#ccc"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}
