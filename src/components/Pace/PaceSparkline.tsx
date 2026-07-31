/** Bar heights, in viewBox units, for the slowest and the fastest kilometer. */
const BAR_MIN_HEIGHT = 5;
const BAR_MAX_HEIGHT = 22;

/** Height of the sparkline's coordinate space. */
const VIEW_HEIGHT = 24;

/** Width of the coordinate space. Non-uniform scaling stretches this to fit. */
const VIEW_WIDTH = 100;

/** Share of each slot taken by the bar, the rest being the gap after it. */
const BAR_FILL = 0.68;

interface PaceSparklineProps {
  /** One pace per kilometer, in minutes per km, in route order. */
  paces: number[];
}

/**
 * The shape of a pacing strategy in about 60px of screen.
 *
 * A taller bar is a faster kilometer, so the eye reads the profile as effort
 * rising and falling rather than as a table of numbers — which is the whole
 * reason to show a strategy graphically before committing to it. Colour comes
 * from `currentColor`, so the bars follow whatever the surrounding card is
 * doing in light and dark mode.
 */
export default function PaceSparkline({ paces }: PaceSparklineProps) {
  if (paces.length === 0) return null;

  const fastest = Math.min(...paces);
  const slowest = Math.max(...paces);
  const range = slowest - fastest;
  const slot = VIEW_WIDTH / paces.length;
  const barWidth = Math.max(slot * BAR_FILL, 0.5);

  return (
    <svg
      className="pace-sparkline"
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      {paces.map((pace, index) => {
        // An even split has no range at all: draw every bar at mid height.
        const fraction = range > 0 ? (slowest - pace) / range : 0.5;
        const height = BAR_MIN_HEIGHT + fraction * (BAR_MAX_HEIGHT - BAR_MIN_HEIGHT);
        return (
          <rect
            key={index}
            x={index * slot}
            y={VIEW_HEIGHT - height}
            width={barWidth}
            height={height}
          />
        );
      })}
    </svg>
  );
}
