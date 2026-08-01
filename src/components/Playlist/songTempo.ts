import { classifyBpm, type BpmMatch, type CadenceTarget } from '../../utils/cadence.ts';
import type { BpmResult } from '../../services/bpm.ts';
import type { PaceEntry, Song, SongPlacement } from '../../types/index.ts';

export interface SongTempo {
  /** The track's tempo, or null when it is unknown. */
  bpm: number | null;
  /** True once a lookup has actually been attempted for this track. */
  looked: boolean;
  /** Verdict against the cadence target for the kilometre this song plays at. */
  match: BpmMatch | null;
  /** Which kilometre that was, for the explanation in the badge. */
  kmIndex: number;
}

interface BuildSongTemposArgs {
  songs: Song[];
  /** Placements in playlist order; may be shorter than songs. */
  placements: SongPlacement[];
  paces: PaceEntry[];
  /** Used for songs with no placement, e.g. those past the finish. */
  avgPaceMinPerKm: number;
  /** Lookup results by ISRC. A null value is a resolved "no tempo found". */
  results: Record<string, BpmResult | null>;
  targetForPace: (paceMinPerKm: number) => CadenceTarget;
}

/**
 * Pair every song with a tempo verdict.
 *
 * The point of doing this per song rather than once for the playlist is that
 * paces vary through a race: on a negative split the target BPM at km 20 is
 * higher than at km 2, so the same track can be in sync early and wrong late.
 * Each song is judged at the kilometre it actually plays.
 */
export function buildSongTempos({
  songs,
  placements,
  paces,
  avgPaceMinPerKm,
  results,
  targetForPace,
}: BuildSongTemposArgs): SongTempo[] {
  const paceByKm = new Map(paces.map((entry) => [entry.kmIndex, entry.paceMinPerKm]));

  return songs.map((song, index) => {
    const placement = placements[index];
    const kmIndex = placement
      ? Math.max(0, Math.floor(placement.startDistance / 1000))
      : 0;

    // A song with no ISRC can never be looked up, so it is unknown rather than
    // pending — saying "no tempo" about it is accurate.
    if (!song.isrc) {
      return { bpm: null, looked: true, match: null, kmIndex };
    }

    const result = results[song.isrc];
    if (result === undefined) {
      return { bpm: null, looked: false, match: null, kmIndex };
    }
    if (result === null) {
      return { bpm: null, looked: true, match: null, kmIndex };
    }

    // A song the race never reaches has no kilometre of its own, so it is
    // judged against the average pace. Reading km 0's pace for it would be
    // arbitrary, and on a conservative-start plan actively misleading.
    const paceMinPerKm = placement
      ? (paceByKm.get(kmIndex) ?? avgPaceMinPerKm)
      : avgPaceMinPerKm;
    const target = targetForPace(paceMinPerKm);

    return {
      bpm: result.bpm,
      looked: true,
      match: classifyBpm(result.bpm, target),
      kmIndex,
    };
  });
}

/** How many of the resolved songs are in sync. */
export function countInSync(tempos: SongTempo[]): number {
  return tempos.filter((tempo) => tempo.match?.inSync).length;
}

/** How many songs have a tempo at all, i.e. the denominator worth showing. */
export function countRated(tempos: SongTempo[]): number {
  return tempos.filter((tempo) => tempo.bpm !== null).length;
}
