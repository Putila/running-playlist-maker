/**
 * Tempo for a Spotify track, without a backend.
 *
 * Spotify's own `audio-features` endpoint (the one that returned `tempo`) was
 * deprecated on 2024-11-27 and returns 403 for any app created after that date,
 * including this one — the reference page still documents the field, which is
 * misleading. What Spotify does still give us is `external_ids.isrc`, an
 * industry identifier that joins to every other music database.
 *
 * So: ISRC -> Deezer. Deezer publishes a `bpm` field, but it is populated for
 * only ~14-16% of tracks (measured: 20 of 140 chart tracks), so it cannot be the
 * primary source. Every track does have a 30-second preview whose CDN sends
 * `Access-Control-Allow-Origin: *`, so the fallback is to measure the tempo in
 * the browser.
 *
 * Two things worth knowing about this file:
 *
 * 1. **JSONP executes whatever Deezer returns as script.** `api.deezer.com`
 *    sends no CORS header, so a plain fetch cannot read it, and JSONP is the way
 *    around that. It is a real trust assumption and the one architectural reason
 *    to put a proxy in front of this later.
 * 2. **Deezer's API terms were not reviewed.** Using their catalogue purely as a
 *    BPM oracle for a non-Deezer app is probably not what those terms envisage.
 *    Fine for a handful of friends; read them before this goes public.
 *
 * Nothing here caches or redistributes Spotify content — only the ISRC leaves
 * Spotify, and an ISRC is an industry identifier rather than Spotify's data, so
 * the Developer Terms' no-caching rule is intact.
 */

export type BpmSource = 'deezer' | 'analysis';

export interface BpmResult {
  bpm: number;
  source: BpmSource;
}

interface CacheEntry {
  /** null records "looked and found nothing", so it is not retried forever. */
  bpm: number | null;
  source?: BpmSource;
  /** Epoch milliseconds. */
  at: number;
}

const CACHE_KEY = 'mara_bpm_cache';

/**
 * A tempo never changes, so a hit is kept forever. A miss might be Deezer
 * missing the track today and having it next month, so it expires.
 */
const NEGATIVE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Stop a runaway playlist from filling localStorage. */
const MAX_CACHE_ENTRIES = 2000;

const JSONP_TIMEOUT_MS = 12_000;

/**
 * Analysis window. Previews are 30 s; the whole thing is used because trimming
 * saves little once the file is already downloaded and decoded.
 */
const PREVIEW_SECONDS = 31;

/**
 * Full rate, deliberately.
 *
 * Downsampling to 22 kHz to halve the decode cost makes the detector fail on
 * every single track with "does not contain any detectable beats" — its
 * peak-picking is tuned for full-rate audio. Measured on one preview: 123 BPM at
 * 48 kHz, nothing at all at 22 kHz. Do not "optimise" this back.
 */
const ANALYSIS_SAMPLE_RATE = 44_100;

// ---------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------

function readCache(): Record<string, CacheEntry> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, CacheEntry>)
      : {};
  } catch {
    // A corrupt or unavailable store should cost a re-lookup, not a crash.
    return {};
  }
}

function writeCache(cache: Record<string, CacheEntry>): void {
  try {
    const keys = Object.keys(cache);
    if (keys.length > MAX_CACHE_ENTRIES) {
      // Drop the oldest first; they are the least likely to be on screen.
      const byAge = keys.sort((a, b) => cache[a].at - cache[b].at);
      for (const key of byAge.slice(0, keys.length - MAX_CACHE_ENTRIES)) {
        delete cache[key];
      }
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Out of quota or private mode: the feature still works, just uncached.
  }
}

/** A cached tempo, `null` for a cached miss, or `undefined` when not cached. */
export function readCachedBpm(isrc: string, now = Date.now()): BpmResult | null | undefined {
  const entry = readCache()[isrc];
  if (!entry) return undefined;
  if (entry.bpm === null) {
    return now - entry.at > NEGATIVE_TTL_MS ? undefined : null;
  }
  return { bpm: entry.bpm, source: entry.source ?? 'analysis' };
}

function cacheBpm(isrc: string, result: BpmResult | null, now = Date.now()): void {
  const cache = readCache();
  cache[isrc] = result === null
    ? { bpm: null, at: now }
    : { bpm: result.bpm, source: result.source, at: now };
  writeCache(cache);
}

/** Wipe every stored tempo. Exposed so the UI can offer a re-analysis. */
export function clearBpmCache(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // Nothing to do; the cache is best effort.
  }
}

export function countCachedBpm(): number {
  return Object.keys(readCache()).length;
}

// ---------------------------------------------------------------------------
// Deezer
// ---------------------------------------------------------------------------

interface DeezerTrack {
  bpm?: number;
  preview?: string;
  error?: { type?: string; message?: string };
}

let jsonpCounter = 0;

/**
 * Call a Deezer endpoint through JSONP.
 *
 * The callback name carries a counter as well as randomness so two lookups
 * fired in the same millisecond cannot collide, and every path — success, error
 * and timeout — removes the global and the script tag.
 */
function deezerJsonp<T>(url: string, timeoutMs = JSONP_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const globals = window as unknown as Record<string, unknown>;
    const name = `__maraDz${(jsonpCounter += 1)}_${Math.random().toString(36).slice(2, 9)}`;
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      delete globals[name];
      script.remove();
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Deezer lookup timed out'));
    }, timeoutMs);

    globals[name] = (data: T) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(data);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Deezer lookup failed'));
    };

    script.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${name}`;
    document.head.appendChild(script);
  });
}

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------

/**
 * The beat detector, imported only when a preview actually has to be analysed.
 *
 * It pulls in a worker and is far larger than anything else on the Music tab,
 * so a runner who never taps "find tempos" never downloads it.
 */
async function loadDetector() {
  const { guess } = await import('web-audio-beat-detector');
  return guess;
}

async function analysePreview(previewUrl: string): Promise<number> {
  const response = await fetch(previewUrl);
  if (!response.ok) throw new Error(`Preview download failed (${response.status})`);
  const bytes = await response.arrayBuffer();

  const context = new OfflineAudioContext(
    2,
    ANALYSIS_SAMPLE_RATE * PREVIEW_SECONDS,
    ANALYSIS_SAMPLE_RATE,
  );
  const buffer = await context.decodeAudioData(bytes);

  const guess = await loadDetector();
  const { bpm } = await guess(buffer);
  return bpm;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** In-flight lookups, so two rows asking for the same ISRC share one request. */
const inFlight = new Map<string, Promise<BpmResult | null>>();

/**
 * Tempo for one ISRC: cache, then Deezer's own figure, then measure the preview.
 *
 * Returns null when the track cannot be resolved at all, which the UI must show
 * as "unknown" rather than as a mismatch.
 */
export async function lookupBpmByIsrc(isrc: string): Promise<BpmResult | null> {
  if (!isrc) return null;

  const cached = readCachedBpm(isrc);
  if (cached !== undefined) return cached;

  const existing = inFlight.get(isrc);
  if (existing) return existing;

  const request = (async (): Promise<BpmResult | null> => {
    try {
      const track = await deezerJsonp<DeezerTrack>(
        `https://api.deezer.com/track/isrc:${encodeURIComponent(isrc)}`,
      );

      if (track.error) {
        cacheBpm(isrc, null);
        return null;
      }

      // Free and instant when it is there, which is a minority of tracks.
      if ((track.bpm ?? 0) > 0) {
        const result: BpmResult = { bpm: Math.round(track.bpm!), source: 'deezer' };
        cacheBpm(isrc, result);
        return result;
      }

      if (!track.preview) {
        cacheBpm(isrc, null);
        return null;
      }

      const measured = await analysePreview(track.preview);
      if (!Number.isFinite(measured) || measured <= 0) {
        cacheBpm(isrc, null);
        return null;
      }

      const result: BpmResult = { bpm: Math.round(measured), source: 'analysis' };
      cacheBpm(isrc, result);
      return result;
    } catch {
      // A timeout, an offline phone, or a track with no detectable beat. Record
      // the miss so a 40-track playlist does not retry all of them on every
      // render, but let it expire.
      cacheBpm(isrc, null);
      return null;
    } finally {
      inFlight.delete(isrc);
    }
  })();

  inFlight.set(isrc, request);
  return request;
}

/**
 * Roughly what analysing a track costs in bytes, for the warning in the UI.
 * Measured across previews: about half a megabyte each.
 */
export const APPROX_PREVIEW_BYTES = 500_000;
