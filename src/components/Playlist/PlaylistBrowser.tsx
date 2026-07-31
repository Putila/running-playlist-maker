import { useCallback, useEffect, useMemo, useState } from 'react';

import Icon from '../ui/Icon.tsx';
import { fetchPlaylistTracks, fetchUserPlaylists } from '../../utils/spotify.ts';
import type { Song, SpotifyPlaylist } from '../../types/index.ts';

interface PlaylistBrowserProps {
  token: string;
  /** Receives the tracks, the playlist id and its name, in that order. */
  onSelectPlaylist: (
    songs: Song[],
    playlistId: string,
    playlistName: string,
  ) => void;
}

/** Show the filter box only once scanning the list by eye stops being viable. */
const FILTER_THRESHOLD = 8;

/**
 * Read a user-facing sentence out of a thrown value. `SpotifyApiError` already
 * carries one, and it extends Error, so one check covers both.
 */
function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * The account's playlists as a tappable list. A phone has no room for a grid of
 * cover-art cards, so this is a vertical list of thumb-sized rows instead, with
 * a filter because a Spotify library is routinely hundreds of playlists long.
 */
export default function PlaylistBrowser({
  token,
  onSelectPlaylist,
}: PlaylistBrowserProps) {
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setError(null);

    fetchUserPlaylists(token)
      .then((data) => {
        if (!cancelled) setPlaylists(data);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(messageOf(cause, 'Could not load your Spotify playlists.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, reloadCount]);

  const handleSelect = useCallback(
    async (playlist: SpotifyPlaylist) => {
      setOpeningId(playlist.id);
      setError(null);
      try {
        const songs = await fetchPlaylistTracks(token, playlist.id);
        if (songs.length === 0) {
          // An empty playlist would leave this screen on show with no
          // explanation, because the app decides what to render from the
          // track count.
          setError(
            `"${playlist.name}" has no playable tracks. Pick a playlist with songs in it.`,
          );
          return;
        }
        onSelectPlaylist(songs, playlist.id, playlist.name);
      } catch (cause: unknown) {
        setError(messageOf(cause, 'Could not load that playlist.'));
      } finally {
        setOpeningId(null);
      }
    },
    [token, onSelectPlaylist],
  );

  const filtered = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return playlists;
    return playlists.filter((playlist) =>
      playlist.name.toLowerCase().includes(needle),
    );
  }, [playlists, filter]);

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">Your playlists</h2>
        {playlists.length > 0 && (
          <span className="card-hint num">
            {filtered.length === playlists.length
              ? playlists.length
              : `${filtered.length} of ${playlists.length}`}
          </span>
        )}
      </div>

      <p className="card-note pl-note">
        Pick the playlist you plan to run to. You can reorder it here and save
        the new order back to Spotify.
      </p>

      {playlists.length >= FILTER_THRESHOLD && (
        <input
          className="input pl-filter"
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter playlists"
          aria-label="Filter playlists by name"
        />
      )}

      {loading && <p className="spinner-text">Loading your playlists…</p>}

      {error && (
        <>
          <p className="error-text">{error}</p>
          <button
            type="button"
            className="btn btn-ghost btn-sm pl-retry"
            onClick={() => setReloadCount((count) => count + 1)}
          >
            <Icon name="sync" size={16} />
            Try again
          </button>
        </>
      )}

      {!loading && !error && playlists.length === 0 && (
        <div className="empty-state">
          <Icon name="music" size={32} className="empty-state-icon" />
          <p className="empty-state-title">No playlists yet</p>
          <p className="empty-state-text">
            Make a playlist in Spotify, then come back and pull it in here.
          </p>
        </div>
      )}

      {!loading && playlists.length > 0 && filtered.length === 0 && (
        <div className="empty-state">
          <p className="empty-state-title">Nothing matches “{filter.trim()}”</p>
          <p className="empty-state-text">Try a shorter piece of the name.</p>
        </div>
      )}

      {filtered.length > 0 && (
        <ul className="pl-list">
          {filtered.map((playlist) => {
            const busy = openingId === playlist.id;
            const dimmed = openingId !== null && !busy;

            return (
              <li key={playlist.id}>
                <button
                  type="button"
                  className={`pl-row${dimmed ? ' pl-row-dim' : ''}`}
                  onClick={() => {
                    void handleSelect(playlist);
                  }}
                  disabled={openingId !== null}
                >
                  {playlist.imageUrl ? (
                    <img
                      className="pl-cover"
                      src={playlist.imageUrl}
                      alt=""
                      width={48}
                      height={48}
                      loading="lazy"
                    />
                  ) : (
                    <span className="pl-cover pl-cover-empty">
                      <Icon name="music" size={20} />
                    </span>
                  )}
                  <span className="pl-info">
                    <span className="pl-name truncate">{playlist.name}</span>
                    <span className="pl-count num">
                      {busy
                        ? 'Loading tracks…'
                        : `${playlist.trackCount} ${playlist.trackCount === 1 ? 'track' : 'tracks'}`}
                    </span>
                  </span>
                  <Icon name="chevronRight" size={18} className="pl-chevron" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
