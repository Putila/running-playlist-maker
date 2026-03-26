import { useState, useCallback, useMemo } from 'react';
import './App.css';

import RouteMap from './components/Map/RouteMap.tsx';
import ElevationProfile from './components/Map/ElevationProfile.tsx';
import PaceEditor from './components/PaceEditor/PaceEditor.tsx';
import SpotifyLogin from './components/SpotifyAuth/SpotifyLogin.tsx';
import PlaylistBrowser from './components/Playlist/PlaylistBrowser.tsx';
import SongList from './components/Playlist/SongList.tsx';
import Timeline from './components/Timeline/Timeline.tsx';

import { useGpxParser } from './hooks/useGpxParser.ts';
import { useSpotifyAuth } from './hooks/useSpotifyAuth.ts';
import { useRacePlan } from './hooks/useRacePlan.ts';

import { generateDefaultPaces } from './utils/pace.ts';
import type { PaceEntry, Song } from './types/index.ts';

function App() {
  // --- GPX file state ---
  const [gpxFile, setGpxFile] = useState<File | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const { trackPoints, waypoints, loading: gpxLoading, error: gpxError } = useGpxParser(gpxFile);

  // --- Pace state ---
  const totalDistanceKm = useMemo(() => {
    if (trackPoints.length === 0) return 0;
    return trackPoints[trackPoints.length - 1].distanceFromStart / 1000;
  }, [trackPoints]);

  const [paces, setPaces] = useState<PaceEntry[]>([]);

  // Auto-generate default paces when track changes
  useMemo(() => {
    if (totalDistanceKm > 0 && paces.length === 0) {
      setPaces(generateDefaultPaces(totalDistanceKm, 5.5));
    }
  }, [totalDistanceKm]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePacesChange = useCallback((newPaces: PaceEntry[]) => {
    setPaces(newPaces);
  }, []);

  // --- Spotify state ---
  const { token, isAuthenticated, login, logout } = useSpotifyAuth();

  // --- Songs state ---
  const [songs, setSongs] = useState<Song[]>([]);

  const handleSelectPlaylist = useCallback((playlistSongs: Song[]) => {
    setSongs(playlistSongs);
  }, []);

  const handleReorderSongs = useCallback((reordered: Song[]) => {
    setSongs(reordered);
  }, []);

  // --- Race plan ---
  const { segments, placements } = useRacePlan(trackPoints, paces, songs);

  const totalDistance = useMemo(() => {
    if (trackPoints.length === 0) return 0;
    return trackPoints[trackPoints.length - 1].distanceFromStart;
  }, [trackPoints]);

  // --- File upload handlers ---
  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0] ?? null;
      if (file) {
        setGpxFile(file);
        setPaces([]);
        setSongs([]);
      }
    },
    [],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);

    const file = e.dataTransfer.files?.[0];
    if (file && (file.name.endsWith('.gpx') || file.type === 'application/gpx+xml')) {
      setGpxFile(file);
      setPaces([]);
      setSongs([]);
    }
  }, []);

  return (
    <div className="app">
      {/* Header */}
      <header className="app-header">
        <div className="header-left">
          <h1 className="app-title">Running Playlist Maker</h1>
        </div>
        <div className="header-right">
          <SpotifyLogin
            isAuthenticated={isAuthenticated}
            onLogin={login}
            onLogout={logout}
          />
        </div>
      </header>

      {/* Main content */}
      <div className="app-layout">
        {/* Left panel */}
        <aside className="panel panel-left">
          {/* File upload */}
          <div
            className={`file-upload-zone ${isDraggingOver ? 'file-upload-zone-active' : ''} ${gpxFile ? 'file-upload-zone-has-file' : ''}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            {gpxFile ? (
              <div className="file-upload-info">
                <span className="file-upload-filename">{gpxFile.name}</span>
                {totalDistanceKm > 0 && (
                  <span className="file-upload-distance">
                    {totalDistanceKm.toFixed(2)} km
                  </span>
                )}
                <button
                  className="btn-small btn-change-file"
                  onClick={() => {
                    setGpxFile(null);
                    setPaces([]);
                    setSongs([]);
                  }}
                >
                  Change file
                </button>
              </div>
            ) : (
              <label className="file-upload-label">
                <input
                  type="file"
                  accept=".gpx"
                  onChange={handleFileSelect}
                  className="file-upload-input"
                />
                <span className="file-upload-icon">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                </span>
                <span className="file-upload-text">
                  Drop a GPX file here or click to browse
                </span>
              </label>
            )}

            {gpxLoading && (
              <div className="file-upload-loading">Parsing GPX file...</div>
            )}
            {gpxError && (
              <div className="file-upload-error">{gpxError}</div>
            )}
          </div>

          {/* Pace editor */}
          {paces.length > 0 && (
            <PaceEditor
              paces={paces}
              onChange={handlePacesChange}
              totalDistanceKm={totalDistanceKm}
            />
          )}
        </aside>

        {/* Center area */}
        <main className="panel panel-center">
          <div className="map-container">
            <RouteMap
              trackPoints={trackPoints}
              waypoints={waypoints}
              songPlacements={placements.length > 0 ? placements : undefined}
              segments={segments.length > 0 ? segments : undefined}
            />
          </div>

          {trackPoints.length > 0 && (
            <div className="center-bottom">
              <ElevationProfile trackPoints={trackPoints} />
              <Timeline
                placements={placements}
                totalDistance={totalDistance}
              />
            </div>
          )}
        </main>

        {/* Right panel */}
        <aside className="panel panel-right">
          {isAuthenticated && token ? (
            <>
              {songs.length === 0 ? (
                <PlaylistBrowser
                  token={token}
                  onSelectPlaylist={handleSelectPlaylist}
                />
              ) : (
                <>
                  <button
                    className="btn-small btn-change-playlist"
                    onClick={() => setSongs([])}
                  >
                    Choose different playlist
                  </button>
                  <SongList
                    songs={songs}
                    placements={placements.length > 0 ? placements : undefined}
                    onReorder={handleReorderSongs}
                  />
                </>
              )}
            </>
          ) : (
            <div className="panel-placeholder">
              <p>Connect to Spotify to browse your playlists and map songs to your route.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default App;
