import { useEffect, useState } from 'react';

import Icon from '../ui/Icon.tsx';
import { useDebounce } from '../../hooks/useDebounce.ts';
import { searchTracks } from '../../utils/spotify.ts';
import { formatMinutesSeconds } from '../../utils/raceDates.ts';
import type { Song } from '../../types/index.ts';

interface SongSearchProps {
  token: string;
  existingSongIds: Set<string>;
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
  onAdd,
}: SongSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Song[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const debouncedQuery = useDebounce(query.trim(), DEBOUNCE_MS);

  useEffect(() => {
    if (!debouncedQuery) {
      setResults([]);
      setError(null);
      setSearched(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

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
        // SpotifyApiError extends Error and already carries a sentence written
        // for the person reading it.
        setError(
          cause instanceof Error && cause.message
            ? cause.message
            : 'Could not search Spotify right now.',
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, debouncedQuery]);

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">Add a song</h2>
        <span className="card-hint">lands at the end</span>
      </div>

      <div className="search-field">
        <Icon name="search" size={18} className="search-icon" />
        <input
          className="input search-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Song or artist"
          aria-label="Search Spotify for a song"
        />
      </div>

      {loading && <p className="spinner-text">Searching Spotify…</p>}

      {error && <p className="error-text search-status">{error}</p>}

      {!loading && !error && searched && results.length === 0 && (
        <p className="spinner-text">Nothing found for “{debouncedQuery}”.</p>
      )}

      {results.length > 0 && (
        <ul className="search-results">
          {results.map((song) => {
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

                <span className="song-length num">
                  {formatMinutesSeconds(song.durationMs / 1000)}
                </span>

                <button
                  type="button"
                  className="search-add"
                  onClick={() => onAdd(song)}
                  disabled={added}
                  aria-label={
                    added
                      ? `${song.name} is already in the playlist`
                      : `Add ${song.name} to the playlist`
                  }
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
