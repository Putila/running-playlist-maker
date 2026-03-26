import { useState, useEffect, useCallback, useRef } from 'react';
import type { Song } from '../../types/index.ts';
import { searchTracks } from '../../utils/spotify.ts';
import { useDebounce } from '../../hooks/useDebounce.ts';

interface SongSearchProps {
  token: string;
  existingSongIds: Set<string>;
  onAdd: (song: Song) => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

export default function SongSearch({
  token,
  existingSongIds,
  onAdd,
}: SongSearchProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Song[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const debouncedQuery = useDebounce(query.trim(), 300);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!debouncedQuery) {
      setResults([]);
      setHasSearched(false);
      return;
    }

    // Cancel any in-flight request
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);

    searchTracks(token, debouncedQuery, 20)
      .then((songs) => {
        if (!controller.signal.aborted) {
          setResults(songs);
          setHasSearched(true);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          console.error('Search failed:', err);
          setResults([]);
          setHasSearched(true);
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [token, debouncedQuery]);

  const handleAdd = useCallback(
    (song: Song) => {
      if (!existingSongIds.has(song.id)) {
        onAdd(song);
      }
    },
    [existingSongIds, onAdd],
  );

  return (
    <div className="song-search">
      <div className="song-search-input-wrapper">
        <svg
          className="song-search-icon"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="text"
          className="song-search-input"
          placeholder="Search for songs to add..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {loading && (
        <div className="song-search-status">Searching...</div>
      )}

      {!loading && hasSearched && results.length === 0 && (
        <div className="song-search-status">No results</div>
      )}

      {results.length > 0 && (
        <ul className="song-search-results">
          {results.map((song) => {
            const isDuplicate = existingSongIds.has(song.id);

            return (
              <li key={song.id} className="song-search-result-item">
                {song.albumArt ? (
                  <img
                    src={song.albumArt}
                    alt=""
                    className="song-album-art"
                    loading="lazy"
                  />
                ) : (
                  <div className="song-album-art song-album-art-placeholder" />
                )}
                <div className="song-info">
                  <span className="song-name">{song.name}</span>
                  <span className="song-artist">{song.artist}</span>
                </div>
                <span className="song-duration">
                  {formatDuration(song.durationMs)}
                </span>
                <button
                  className="song-search-add-btn"
                  onClick={() => handleAdd(song)}
                  disabled={isDuplicate}
                  title={isDuplicate ? 'Already in playlist' : 'Add to playlist'}
                >
                  +
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
