/**
 * The one palette for songs.
 *
 * A song's colour is its identity across the whole app: the stretch of route on
 * the map, the block in the strip under it, the swatch in the legend and the row
 * in the linear view all have to agree, or the colours mean nothing. This lived
 * as three separate copies of the same array (RouteMap, LinearRouteView and the
 * old Timeline), which is exactly the kind of duplication that drifts.
 *
 * The values are deliberately literal hex rather than design tokens: Leaflet
 * needs real colours (it applies pathOptions via setStyle(), which sets SVG
 * presentation attributes and cannot resolve a custom property), and these have
 * to stay legible over map tiles in both colour schemes.
 */
export const SONG_COLORS = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
  '#DDA0DD', '#98D8C8', '#F7DC6F', '#BB8FCE', '#85C1E9',
  '#F8C471', '#82E0AA', '#F1948A', '#AED6F1', '#D2B4DE',
  '#A3E4D7', '#FAD7A0', '#A9CCE3', '#D5F5E3', '#FADBD8',
];

/**
 * Colour for the nth song in the running order. Wraps, so a playlist longer
 * than the palette repeats rather than running out.
 */
export function colorForIndex(index: number): string {
  const count = SONG_COLORS.length;
  // Floor and re-wrap so a negative or fractional index can never index past
  // the end and hand back `undefined` as a colour.
  const wrapped = ((Math.floor(index) % count) + count) % count;
  return SONG_COLORS[wrapped];
}

/** Darken a hex colour by a flat amount per channel (0–255), for borders. */
export function darkenColor(hex: string, amount: number): string {
  const num = parseInt(hex.replace('#', ''), 16);
  if (Number.isNaN(num)) return hex;
  const r = Math.max(0, (num >> 16) - amount);
  const g = Math.max(0, ((num >> 8) & 0x00ff) - amount);
  const b = Math.max(0, (num & 0x0000ff) - amount);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}
