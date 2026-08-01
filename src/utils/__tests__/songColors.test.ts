import { describe, it, expect } from 'vitest';
import { SONG_COLORS, colorForIndex, darkenColor } from '../songColors.ts';

describe('SONG_COLORS', () => {
  it('holds only valid 6-digit hex colours', () => {
    for (const color of SONG_COLORS) {
      expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  it('has no duplicates, so two songs never share a colour before wrapping', () => {
    const unique = new Set(SONG_COLORS.map((c) => c.toUpperCase()));
    expect(unique.size).toBe(SONG_COLORS.length);
  });
});

describe('colorForIndex', () => {
  it('returns the palette in order', () => {
    expect(colorForIndex(0)).toBe(SONG_COLORS[0]);
    expect(colorForIndex(3)).toBe(SONG_COLORS[3]);
  });

  it('wraps for playlists longer than the palette', () => {
    expect(colorForIndex(SONG_COLORS.length)).toBe(SONG_COLORS[0]);
    expect(colorForIndex(SONG_COLORS.length + 2)).toBe(SONG_COLORS[2]);
  });

  it('never returns undefined for an odd index', () => {
    for (const index of [-1, -21, 1.5, 0.1, 999]) {
      expect(colorForIndex(index)).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });
});

describe('darkenColor', () => {
  it('subtracts the amount from every channel', () => {
    expect(darkenColor('#808080', 0x20)).toBe('#606060');
  });

  it('clamps at black instead of wrapping around', () => {
    expect(darkenColor('#100505', 30)).toBe('#000000');
  });

  it('keeps six digits when a channel darkens into single digits', () => {
    expect(darkenColor('#FF1005', 15)).toBe('#f00100');
  });

  it('passes an unparseable value straight through', () => {
    expect(darkenColor('not-a-colour', 20)).toBe('not-a-colour');
  });
});
