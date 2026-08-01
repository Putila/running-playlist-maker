import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  clearBpmCache,
  countCachedBpm,
  lookupBpmByIsrc,
  readCachedBpm,
} from '../bpm.ts';

/**
 * Deezer is reached through JSONP, so there is no fetch to stub: the module
 * appends a <script> and waits for a global callback. This stands in for the
 * network by watching for that script tag and invoking the callback itself.
 */
function stubDeezer(respond: (isrc: string) => unknown | 'timeout') {
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLScriptElement)) continue;
        const url = new URL(node.src);
        const callback = url.searchParams.get('callback');
        if (!callback) continue;

        const isrc = decodeURIComponent(
          url.pathname.replace('/track/isrc:', ''),
        );
        const body = respond(isrc);
        if (body === 'timeout') continue;

        // Asynchronously, the way a real script load would resolve.
        queueMicrotask(() => {
          const fn = (window as unknown as Record<string, unknown>)[callback];
          if (typeof fn === 'function') (fn as (data: unknown) => void)(body);
        });
      }
    }
  });
  observer.observe(document.head, { childList: true });
  return () => observer.disconnect();
}

describe('bpm cache', () => {
  beforeEach(() => {
    localStorage.clear();
    clearBpmCache();
  });

  it('reports nothing cached for an unseen ISRC', () => {
    expect(readCachedBpm('NEVERSEEN001')).toBeUndefined();
  });

  it('survives a corrupt cache rather than throwing', () => {
    localStorage.setItem('mara_bpm_cache', '{ not json');
    expect(readCachedBpm('ANY')).toBeUndefined();
    expect(countCachedBpm()).toBe(0);
  });

  it('keeps a hit forever but lets a miss expire', async () => {
    const stop = stubDeezer(() => ({ bpm: 128, preview: 'https://x/p.mp3' }));
    await lookupBpmByIsrc('HIT000000001');
    stop();

    const dayMs = 24 * 60 * 60 * 1000;
    // A year on, a real tempo is still a real tempo.
    expect(readCachedBpm('HIT000000001', Date.now() + 365 * dayMs)).toEqual({
      bpm: 128,
      source: 'deezer',
    });

    const stopMiss = stubDeezer(() => ({ error: { type: 'DataException' } }));
    await lookupBpmByIsrc('MISS00000001');
    stopMiss();

    // Still remembered a day later, so a playlist does not re-request it.
    expect(readCachedBpm('MISS00000001', Date.now() + dayMs)).toBeNull();
    // But not held against the track forever.
    expect(readCachedBpm('MISS00000001', Date.now() + 8 * dayMs)).toBeUndefined();
  });
});

describe('lookupBpmByIsrc', () => {
  beforeEach(() => {
    localStorage.clear();
    clearBpmCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns null for an empty ISRC without touching the network', async () => {
    let called = false;
    const stop = stubDeezer(() => {
      called = true;
      return {};
    });
    expect(await lookupBpmByIsrc('')).toBeNull();
    stop();
    expect(called).toBe(false);
  });

  it("prefers Deezer's own tempo and does not download a preview", async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const stop = stubDeezer(() => ({ bpm: 119.84, preview: 'https://x/p.mp3' }));

    const result = await lookupBpmByIsrc('DEEZ00000001');
    stop();

    expect(result).toEqual({ bpm: 120, source: 'deezer' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('records a miss when Deezer has neither a tempo nor a preview', async () => {
    const stop = stubDeezer(() => ({ bpm: 0 }));
    expect(await lookupBpmByIsrc('NOPREVIEW001')).toBeNull();
    stop();
    expect(readCachedBpm('NOPREVIEW001')).toBeNull();
  });

  it('treats a Deezer error object as a miss', async () => {
    const stop = stubDeezer(() => ({
      error: { type: 'DataException', message: 'no data' },
    }));
    expect(await lookupBpmByIsrc('BADISRC00001')).toBeNull();
    stop();
  });

  it('answers from cache the second time, with no second request', async () => {
    let requests = 0;
    const stop = stubDeezer(() => {
      requests += 1;
      return { bpm: 174 };
    });

    await lookupBpmByIsrc('CACHED000001');
    const second = await lookupBpmByIsrc('CACHED000001');
    stop();

    expect(second).toEqual({ bpm: 174, source: 'deezer' });
    expect(requests).toBe(1);
  });

  it('shares one request between callers asking at the same moment', async () => {
    let requests = 0;
    const stop = stubDeezer(() => {
      requests += 1;
      return { bpm: 150 };
    });

    const [a, b, c] = await Promise.all([
      lookupBpmByIsrc('SHARED000001'),
      lookupBpmByIsrc('SHARED000001'),
      lookupBpmByIsrc('SHARED000001'),
    ]);
    stop();

    expect(requests).toBe(1);
    expect(a).toEqual(b);
    expect(b).toEqual(c);
  });

  it('does not wedge on a lookup that never answers', async () => {
    vi.useFakeTimers();
    const stop = stubDeezer(() => 'timeout');

    const pending = lookupBpmByIsrc('TIMEOUT00001');
    await vi.advanceTimersByTimeAsync(13_000);
    const result = await pending;
    stop();
    vi.useRealTimers();

    expect(result).toBeNull();
  });

  it('leaves no callback globals or script tags behind', async () => {
    const before = Object.keys(window).filter((k) => k.startsWith('__maraDz'));
    const scriptsBefore = document.head.querySelectorAll('script').length;

    const stop = stubDeezer(() => ({ bpm: 100 }));
    await lookupBpmByIsrc('CLEANUP00001');
    stop();

    expect(
      Object.keys(window).filter((k) => k.startsWith('__maraDz')),
    ).toEqual(before);
    expect(document.head.querySelectorAll('script').length).toBe(scriptsBefore);
  });
});
