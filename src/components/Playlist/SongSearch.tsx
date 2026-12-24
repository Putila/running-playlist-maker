import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import TempoBadge from './TempoBadge.tsx';
import { buildSongTempos, type SongTempo } from './songTempo.ts';
import { useBpmAnalysis } from '../../hooks/useBpmAnalysis.ts';
import { useDebounce } from '../../hooks/useDebounce.ts';
import { searchTracks } from '../../utils/spotify.ts';
import { translateSpotifyError } from '../../utils/spotifyErrors.ts';
import { formatMinutesSeconds } from '../../utils/raceDates.ts';
import type { CadenceTarget } from '../../utils/cadence.ts';
import type { Song } from '../../types/index.ts';

interface SongSearchProps {
  token: string;
  existingSongIds: Set<string>;
  /** Cadence target for race pace, which search results are judged against. */
  cadenceTarget: CadenceTarget;
  avgPaceMinPerKm: number;
  onAdd: (song: Song) => void;
}

/** Keystrokes settle for this long before a request goes out. */
const DEBOUNCE_MS = 300;

/** Short enough that the whole result list fits on a phone without nesting a scroller. */
const RESULT_LIMIT = 10;

/**
 * Add a hype song without leaving the race plan. Kept beneath the running order
 * because it is the rarer job: most of the time you are shuffling songs you
 * already have, not hunting for new ones.
 */
export default function SongSearch({
  token,
  existingSongIds,
  cadenceTarget,
  avgPaceMinPerKm,
  onAdd,
}: SongSearchProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Song[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [inSyncOnly, setInSyncOnly] = useState(false);

  const bpm = useBpmAnalysis(results);

  // Search results have no placement yet, so they are judged against race pace
  // rather than a kilometre: a song being added has not been given a spot in the
  // running order, and implying otherwise would be false precision.
  const tempos = useMemo(
    () =>
      buildSongTempos({
        songs: results,
        placements: [],
        paces: [],
        avgPaceMinPerKm,
        results: bpm.results,
        targetForPace: () => cadenceTarget,
      }),
    [results, avgPaceMinPerKm, bpm.results, cadenceTarget],
  );

  const visible: { song: Song; tempo: SongTempo }[] = useMemo(() => {
    const paired = results.map((song, index) => ({ song, tempo: tempos[index] }));
    return inSyncOnly
      ? paired.filter((row) => row.tempo?.match?.inSync)
      : paired;
  }, [results, tempos, inSyncOnly]);

  const hiddenCount = results.length - visible.length;

  const debouncedQuery = useDebounce(query.trim(), DEBOUNCE_MS);

  // State that follows the request is reset while rendering, not in the effect.
  // These are the effect's dependencies, so every refetch starts clean.
  const [seen, setSeen] = useState({ token, debouncedQuery, t });
  if (
    debouncedQuery !== seen.debouncedQuery ||
    token !== seen.token ||
    t !== seen.t
  ) {
    setSeen({ token, debouncedQuery, t });
    setError(null);
    setLoading(debouncedQuery !== '');
    if (debouncedQuery !== seen.debouncedQuery) {
      // A new query has unchecked tempos, so an inherited filter would hide
      // every result and look like "nothing found".
      setInSyncOnly(false);
    }
    if (!debouncedQuery) {
      setResults([]);
      setSearched(false);
    }
  }

  useEffect(() => {
    if (!debouncedQuery) return;

    let cancelled = false;

    searchTracks(token, debouncedQuery, RESULT_LIMIT)
      .then((songs) => {
        if (cancelled) return;
        setResults(songs);
        setSearched(true);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setResults([]);
        setSearched(true);
        setError(translateSpotifyError(t, cause, 'music.errors.search'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, debouncedQuery, t]);

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">{t('music.search.title')}</h2>
        <span className="card-hint">{t('music.search.hint')}</span>
      </div>

      <div className="search-field">
        <Icon name="search" size={18} className="search-icon" />
        <input
          className="input search-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('music.search.placeholder')}
          aria-label={t('music.search.inputAria')}
        />
      </div>

      {loading && <p className="spinner-text">{t('music.search.searching')}</p>}

      {error && <p className="error-text search-status">{error}</p>}

      {!loading && !error && searched && results.length === 0 && (
        <p className="spinner-text">
          {t('music.search.nothingFound', { query: debouncedQuery })}
        </p>
      )}

      {results.length > 0 && (
        <div className="search-tempo-bar">
          {bpm.status === 'running' ? (
            <span className="card-note num" role="status">
              {t('music.tempo.checkingTempo', {
                done: bpm.done,
                total: bpm.total,
              })}
            </span>
          ) : bpm.pending > 0 ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={bpm.start}
            >
              <Icon name="activity" size={16} />
              {t('music.search.checkTempo')}
            </button>
          ) : (
            <span className="card-note num">
              {t('music.search.bpmRanges', {
                oneToOne: `${cadenceTarget.bpmRange[0]}–${cadenceTarget.bpmRange[1]}`,
                halfTime: `${cadenceTarget.halfTimeBpmRange[0]}–${cadenceTarget.halfTimeBpmRange[1]}`,
              })}
            </span>
          )}

          {bpm.known > 0 && bpm.status !== 'running' && (
            <button
              type="button"
              className={`chip ${inSyncOnly ? 'chip-active' : ''}`}
              aria-pressed={inSyncOnly}
              onClick={() => setInSyncOnly((previous) => !previous)}
            >
              {t('music.search.inSyncOnly')}
            </button>
          )}
        </div>
      )}

      {inSyncOnly && hiddenCount > 0 && (
        <p className="card-note">
          {t('music.search.hidden', { count: hiddenCount })}
        </p>
      )}

      {visible.length > 0 && (
        <ul className="search-results">
          {visible.map(({ song, tempo }) => {
            const added = existingSongIds.has(song.id);

            return (
              <li key={song.id} className="search-row">
                {song.albumArt ? (
                  <img
                    className="song-art"
                    src={song.albumArt}
                    alt=""
                    width={44}
                    height={44}
                    loading="lazy"
                  />
                ) : (
                  <span className="song-art song-art-empty">
                    <Icon name="music" size={18} />
                  </span>
                )}

                <div className="song-main">
                  <span className="song-name truncate">{song.name}</span>
                  <span className="song-artist truncate">{song.artist}</span>
                </div>

                <TempoBadge tempo={tempo} />

                <span className="song-length num">
                  {formatMinutesSeconds(song.durationMs / 1000)}
                </span>

                <button
                  type="button"
                  className="search-add"
                  onClick={() => onAdd(song)}
                  disabled={added}
                  aria-label={t(
                    added
                      ? 'music.search.alreadyAdded'
                      : 'music.search.addSong',
                    { name: song.name },
                  )}
                >
                  <Icon name={added ? 'check' : 'plus'} size={20} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
