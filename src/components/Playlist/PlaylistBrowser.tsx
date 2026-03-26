import { useState, useEffect, useCallback } from 'react';
import type { Song, SpotifyPlaylist } from '../../types/index.ts';
import { fetchUserPlaylists, fetchPlaylistTracks } from '../../utils/spotify.ts';

interface PlaylistBrowserProps {
  token: string;
  onSelectPlaylist: (songs: Song[], playlistId: string) => void;
}

export default function PlaylistBrowser({
  token,
  onSelectPlaylist,
}: PlaylistBrowserProps) {
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingTracks, setLoadingTracks] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    setLoading(true);
    setError(null);

    fetchUserPlaylists(token)
      .then((data) => {
        if (!cancelled) {
          setPlaylists(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load playlists');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSelect = useCallback(
    async (playlist: SpotifyPlaylist) => {
      setLoadingTracks(playlist.id);
      try {
        const songs = await fetchPlaylistTracks(token, playlist.id);
        onSelectPlaylist(songs, playlist.id);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to load tracks',
        );
      } finally {
        setLoadingTracks(null);
      }
    },
    [token, onSelectPlaylist],
  );

  if (loading) {
    return (
      <div className="playlist-browser">
        <h3>Your Playlists</h3>
        <div className="loading-spinner">Loading playlists...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="playlist-browser">
        <h3>Your Playlists</h3>
        <div className="error-message">{error}</div>
      </div>
    );
  }

  if (playlists.length === 0) {
    return (
      <div className="playlist-browser">
        <h3>Your Playlists</h3>
        <p>No playlists found.</p>
      </div>
    );
  }

  return (
    <div className="playlist-browser">
      <h3>Your Playlists</h3>
      <div className="playlist-grid">
        {playlists.map((pl) => (
          <button
            key={pl.id}
            className="playlist-card"
            onClick={() => handleSelect(pl)}
            disabled={loadingTracks === pl.id}
          >
            {pl.imageUrl ? (
              <img
                src={pl.imageUrl}
                alt={pl.name}
                className="playlist-card-img"
              />
            ) : (
              <div className="playlist-card-img playlist-card-img-placeholder">
                <span>No image</span>
              </div>
            )}
            <div className="playlist-card-info">
              <span className="playlist-card-name">{pl.name}</span>
              <span className="playlist-card-count">
                {loadingTracks === pl.id
                  ? 'Loading...'
                  : `${pl.trackCount} tracks`}
              </span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
