import { describe, it, expect } from 'vitest';

import { buildSongTempos, countInSync, countRated } from '../songTempo.ts';
import { cadenceTargetFor } from '../../../utils/cadence.ts';
import type { BpmResult } from '../../../services/bpm.ts';
import type { PaceEntry, Song, SongPlacement } from '../../../types/index.ts';

function song(id: string, isrc?: string): Song {
  return {
    id,
    name: `Song ${id}`,
    artist: 'Artist',
    albumArt: '',
    durationMs: 210_000,
    uri: `spotify:track:${id}`,
    isrc,
  };
}

function placementAt(startKm: number): SongPlacement {
  return {
    song: song('x'),
    startDistance: startKm * 1000,
    endDistance: (startKm + 0.7) * 1000,
    startTime: startKm * 315,
    endTime: (startKm + 0.7) * 315,
  };
}

/** 178 cm, no calibration — the app's default. */
const targetForPace = (paceMinPerKm: number) => cadenceTargetFor(paceMinPerKm, 178);

describe('buildSongTempos', () => {
  it('marks a song with no ISRC as looked-at and unknown', () => {
    const [tempo] = buildSongTempos({
      songs: [song('a')],
      placements: [placementAt(0)],
      paces: [],
      avgPaceMinPerKm: 5.25,
      results: {},
      targetForPace,
    });

    expect(tempo.bpm).toBeNull();
    // Nothing will ever resolve it, so calling it "pending" would be a lie.
    expect(tempo.looked).toBe(true);
    expect(tempo.match).toBeNull();
  });

  it('separates "not checked yet" from "checked and not found"', () => {
    const results: Record<string, BpmResult | null> = { FOUND0000001: null };

    const [pending, missing] = buildSongTempos({
      songs: [song('a', 'PENDING00001'), song('b', 'FOUND0000001')],
      placements: [placementAt(0), placementAt(1)],
      paces: [],
      avgPaceMinPerKm: 5.25,
      results,
      targetForPace,
    });

    expect(pending.looked).toBe(false);
    expect(missing.looked).toBe(true);
    expect(missing.bpm).toBeNull();
  });

  it('judges each song against the pace of the kilometre it plays at', () => {
    // A negative split: slow at km 0, quick at km 20.
    const paces: PaceEntry[] = [
      { kmIndex: 0, paceMinPerKm: 6.0 }, // 167 spm at 178 cm -> 163-171
      { kmIndex: 20, paceMinPerKm: 4.5 }, // 178 spm -> 174-182
    ];

    // One tempo, 178 BPM, placed at both kilometres.
    const results: Record<string, BpmResult | null> = {
      EARLY0000001: { bpm: 178, source: 'analysis' },
      LATE00000001: { bpm: 178, source: 'analysis' },
    };

    const [early, late] = buildSongTempos({
      songs: [song('a', 'EARLY0000001'), song('b', 'LATE00000001')],
      placements: [placementAt(0), placementAt(20)],
      paces,
      avgPaceMinPerKm: 5.25,
      results,
      targetForPace,
    });

    // This is the whole point of doing it per song: the same track is wrong
    // early and right late.
    expect(early.kmIndex).toBe(0);
    expect(early.match?.inSync).toBe(false);
    expect(late.kmIndex).toBe(20);
    expect(late.match?.inSync).toBe(true);
  });

  it('accepts a half-time match', () => {
    const results: Record<string, BpmResult | null> = {
      HALF00000001: { bpm: 86, source: 'deezer' },
    };
    const [tempo] = buildSongTempos({
      songs: [song('a', 'HALF00000001')],
      placements: [placementAt(0)],
      paces: [{ kmIndex: 0, paceMinPerKm: 5.25 }], // 171 spm -> half 84-88
      avgPaceMinPerKm: 5.25,
      results,
      targetForPace,
    });

    expect(tempo.match?.inSync).toBe(true);
    expect(tempo.match?.ratio).toBe('2:1');
  });

  it('falls back to the average pace for a song with no placement', () => {
    const results: Record<string, BpmResult | null> = {
      NOPLACE00001: { bpm: 171, source: 'analysis' },
    };
    const [tempo] = buildSongTempos({
      songs: [song('a', 'NOPLACE00001')],
      placements: [], // past the finish, so never placed
      paces: [{ kmIndex: 0, paceMinPerKm: 9 }],
      avgPaceMinPerKm: 5.25,
      results,
      targetForPace,
    });

    // km 0 has no placement, so the average applies rather than km 0's pace.
    expect(tempo.kmIndex).toBe(0);
    expect(tempo.match?.inSync).toBe(true);
  });

  it('matches songs to placements by index, so a repeated track is not merged', () => {
    const results: Record<string, BpmResult | null> = {
      SAME00000001: { bpm: 178, source: 'analysis' },
    };
    const twice = [song('a', 'SAME00000001'), song('a', 'SAME00000001')];

    const tempos = buildSongTempos({
      songs: twice,
      placements: [placementAt(0), placementAt(20)],
      paces: [
        { kmIndex: 0, paceMinPerKm: 6.0 },
        { kmIndex: 20, paceMinPerKm: 4.5 },
      ],
      avgPaceMinPerKm: 5.25,
      results,
      targetForPace,
    });

    expect(tempos).toHaveLength(2);
    expect(tempos[0].match?.inSync).toBe(false);
    expect(tempos[1].match?.inSync).toBe(true);
  });
});

describe('counts', () => {
  const tempos = buildSongTempos({
    songs: [
      song('a', 'INSYNC000001'),
      song('b', 'OFFBEAT00001'),
      song('c', 'UNKNOWN00001'),
      song('d'), // no ISRC at all
    ],
    placements: [placementAt(0), placementAt(1), placementAt(2), placementAt(3)],
    paces: [],
    avgPaceMinPerKm: 5.25, // 171 spm -> 167-175
    results: {
      INSYNC000001: { bpm: 171, source: 'analysis' },
      OFFBEAT00001: { bpm: 140, source: 'analysis' },
      UNKNOWN00001: null,
    },
    targetForPace,
  });

  it('counts only the songs with a tempo as rated', () => {
    expect(countRated(tempos)).toBe(2);
  });

  it('counts only genuine matches as in sync', () => {
    expect(countInSync(tempos)).toBe(1);
  });
});
