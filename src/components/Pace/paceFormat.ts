/**
 * Presentation-only time formatting for the Pace tab.
 *
 * These live next to the screen rather than in src/utils because they encode
 * layout decisions — how short a label may be before a chip or a table column
 * stops fitting on a 390px phone — not race arithmetic.
 */

/** Zero-pad to two digits, for the minute and second fields of a clock. */
function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/**
 * Compact race time for chips and headings: '1:30' for a round hour and
 * minute, '1:52:30' once seconds matter, '48 min' for a sub-hour target.
 */
export function formatRaceTimeShort(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours === 0) {
    return rest === 0 ? `${minutes} min` : `${minutes}:${pad(rest)}`;
  }
  if (rest === 0) return `${hours}:${pad(minutes)}`;
  return `${hours}:${pad(minutes)}:${pad(rest)}`;
}

/**
 * Elapsed clock for a splits column: '4:45' early in the race, '1:52:30' late.
 * Dropping the leading '0:' buys back the column width a phone does not have.
 */
export function formatElapsedClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(rest)}`
    : `${minutes}:${pad(rest)}`;
}

/**
 * A signed time difference, using a real minus sign so '+5:00' and '−5:00'
 * line up to the same width in a tabular-nums column. Zero carries no sign.
 */
export function formatSignedDelta(seconds: number): string {
  const rounded = Math.round(seconds);
  const absolute = Math.abs(rounded);
  const hours = Math.floor(absolute / 3600);
  const minutes = Math.floor((absolute % 3600) / 60);
  const rest = absolute % 60;
  const magnitude =
    hours > 0
      ? `${hours}:${pad(minutes)}:${pad(rest)}`
      : `${minutes}:${pad(rest)}`;
  if (rounded === 0) return magnitude;
  return `${rounded > 0 ? '+' : '−'}${magnitude}`;
}
