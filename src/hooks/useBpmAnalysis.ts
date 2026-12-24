import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  clearBpmCache,
  lookupBpmByIsrc,
  readCachedBpm,
  type BpmResult,
} from '../services/bpm.ts';
import { setBpmJob, type BpmJob } from '../services/bpmProgress.ts';
import type { Song } from '../types/index.ts';

export type BpmStatus = 'idle' | 'running' | 'done';

export interface BpmAnalysis {
  /** Known tempos by ISRC. A null value means "looked, found nothing". */
  results: Record<string, BpmResult | null>;
  status: BpmStatus;
  /** Tracks resolved so far in the current run. */
  done: number;
  /** Tracks this run will attempt. */
  total: number;
  /** Tracks Spotify gave no ISRC for, which can never be looked up. */
  withoutIsrc: number;
  /** Tracks with a known tempo right now. */
  known: number;
  /** How many still need a lookup, i.e. what pressing start would cost. */
  pending: number;
  start: () => void;
  cancel: () => void;
  forget: () => void;
}

/**
 * Resolve the tempo of every song in a playlist, on demand.
 *
 * Deliberately not automatic. Deezer publishes a tempo for only about a sixth of
 * tracks, so most have to be measured from a 30-second preview — half a megabyte
 * each, which for a 40-track playlist is roughly 19 MB. Starting that on its own
 * the moment someone opens the Music tab on mobile data would be rude, so it
 * takes a tap and shows what it is doing.
 *
 * Lookups run one at a time: decoding audio is CPU-bound, and two at once on a
 * phone buys little and janks the list.
 */
export function useBpmAnalysis(
  songs: Song[],
  /** Named so a progress indicator elsewhere can say what is being scanned. */
  source: BpmJob['source'] = 'playlist',
): BpmAnalysis {
  const [results, setResults] = useState<Record<string, BpmResult | null>>({});
  const [status, setStatus] = useState<BpmStatus>('idle');
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);

  // Set when a run should stop: the user cancelled, or the component unmounted.
  const cancelled = useRef(false);

  const isrcs = useMemo(() => {
    const seen = new Set<string>();
    for (const song of songs) {
      if (song.isrc) seen.add(song.isrc);
    }
    return [...seen];
  }, [songs]);

  const withoutIsrc = useMemo(
    () => songs.filter((song) => !song.isrc).length,
    [songs],
  );

  // Anything already resolved in a previous session shows up immediately, with
  // no network at all.
  // Keyed on the content, so a caller passing a fresh array does not loop.
  const isrcKey = isrcs.join();
  const [seenKey, setSeenKey] = useState('');
  if (isrcKey !== seenKey) {
    setSeenKey(isrcKey);
    setResults((previous) => {
      const next = { ...previous };
      let changed = false;
      for (const isrc of isrcs) {
        if (isrc in next) continue;
        const cached = readCachedBpm(isrc);
        if (cached !== undefined) {
          next[isrc] = cached;
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }

  useEffect(
    () => () => {
      cancelled.current = true;
      // Unmounting mid-scan stops the queue, so the app-wide indicator must not
      // be left showing a job that is no longer running.
      setBpmJob(null);
    },
    [],
  );

  const pending = useMemo(
    () => isrcs.filter((isrc) => !(isrc in results)).length,
    [isrcs, results],
  );

  const known = useMemo(
    () => Object.values(results).filter((value) => value !== null).length,
    [results],
  );

  const start = useCallback(() => {
    const queue = isrcs.filter((isrc) => readCachedBpm(isrc) === undefined);
    if (queue.length === 0) {
      setStatus('done');
      return;
    }

    cancelled.current = false;
    setStatus('running');
    setDone(0);
    setTotal(queue.length);
    setBpmJob({ done: 0, total: queue.length, source });

    void (async () => {
      let completed = 0;
      for (const isrc of queue) {
        if (cancelled.current) break;
        const result = await lookupBpmByIsrc(isrc);
        if (cancelled.current) break;
        completed += 1;
        setResults((previous) => ({ ...previous, [isrc]: result }));
        setDone(completed);
        setBpmJob({ done: completed, total: queue.length, source });
      }
      setBpmJob(null);
      if (!cancelled.current) setStatus('done');
    })();
  }, [isrcs, source]);

  const cancel = useCallback(() => {
    cancelled.current = true;
    setStatus('idle');
    setBpmJob(null);
  }, []);

  const forget = useCallback(() => {
    cancelled.current = true;
    setBpmJob(null);
    clearBpmCache();
    setResults({});
    setStatus('idle');
    setDone(0);
    setTotal(0);
  }, []);

  return {
    results,
    status,
    done,
    total,
    withoutIsrc,
    known,
    pending,
    start,
    cancel,
    forget,
  };
}
