import { useState, useCallback, useMemo, useEffect } from 'react';
import './App.css';

import RouteMap from './components/Map/RouteMap.tsx';
import ElevationProfile from './components/Map/ElevationProfile.tsx';
import MapLayerControl, { TILE_LAYERS } from './components/Map/MapLayerControl.tsx';
import MapViewSwitcher from './components/Map/MapViewSwitcher.tsx';
import LinearRouteView from './components/Map/LinearRouteView.tsx';
import PaceEditor from './components/PaceEditor/PaceEditor.tsx';
import SpotifyLogin from './components/SpotifyAuth/SpotifyLogin.tsx';
import PlaylistBrowser from './components/Playlist/PlaylistBrowser.tsx';
import SongList from './components/Playlist/SongList.tsx';
import SongSearch from './components/Playlist/SongSearch.tsx';
import Timeline from './components/Timeline/Timeline.tsx';
import StartScreen from './components/StartScreen/StartScreen.tsx';
import CoachScreen from './components/Coach/CoachScreen.tsx';

import { useGpxParser } from './hooks/useGpxParser.ts';
import { useSpotifyAuth } from './hooks/useSpotifyAuth.ts';
import { useRacePlan } from './hooks/useRacePlan.ts';
import { useStorage } from './hooks/useStorage.ts';

import { generateDefaultPaces } from './utils/pace.ts';
import { reorderPlaylistOnSpotify } from './utils/spotify.ts';
import type { PaceEntry, Song, MapViewMode } from './types/index.ts';
import type { RouteData } from './services/storage.ts';

function App() {
  // --- App mode ---
  const [appMode, setAppMode] = useState<'start' | 'planning' | 'coach'>('start');

  // --- Storage ---
  const storage = useStorage();
  const [savedRoutes, setSavedRoutes] = useState<RouteData[]>([]);

  useEffect(() => {
    storage.listRoutes().then(setSavedRoutes);
  }, [storage]);

  const refreshSavedRoutes = useCallback(() => {
    storage.listRoutes().then(setSavedRoutes);
  }, [storage]);

  const handleDeleteRoute = useCallback(
    async (id: string) => {
      await storage.deleteRoute(id);
      refreshSavedRoutes();
    },
    [storage, refreshSavedRoutes],
  );

  // --- GPX file state ---
  const [gpxInput, setGpxInput] = useState<File | string | null>(null);
  const [gpxFileName, setGpxFileName] = useState<string>('');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const { trackPoints, waypoints, loading: gpxLoading, error: gpxError } = useGpxParser(gpxInput);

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

  // --- Map view state ---
  const [mapViewMode, setMapViewMode] = useState<MapViewMode>('map');
  const [tileLayer, setTileLayer] = useState<string>(TILE_LAYERS[0].url);

  // --- Songs state ---
  const [songs, setSongs] = useState<Song[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'success' | 'error'>('idle');

  const handleSelectPlaylist = useCallback((playlistSongs: Song[], playlistId: string) => {
    setSongs(playlistSongs);
    setSelectedPlaylistId(playlistId);
  }, []);

  const handleReorderSongs = useCallback((reordered: Song[]) => {
    setSongs(reordered);
  }, []);

  const handleDeleteSong = useCallback((songId: string) => {
    setSongs((prev) => prev.filter((s) => s.id !== songId));
  }, []);

  const handleAddSong = useCallback((song: Song) => {
    setSongs((prev) => [...prev, song]);
  }, []);

  const handleSyncToSpotify = useCallback(async () => {
    if (!token || !selectedPlaylistId || songs.length === 0) return;
    setSyncing(true);
    setSyncStatus('idle');
    try {
      await reorderPlaylistOnSpotify(token, selectedPlaylistId, songs.map(s => s.uri));
      setSyncStatus('success');
      setTimeout(() => setSyncStatus('idle'), 3000);
    } catch {
      setSyncStatus('error');
      setTimeout(() => setSyncStatus('idle'), 5000);
    } finally {
      setSyncing(false);
    }
  }, [token, selectedPlaylistId, songs]);

  const existingSongIds = useMemo(
    () => new Set(songs.map((s) => s.id)),
    [songs],
  );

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
        setGpxInput(file);
        setGpxFileName(file.name);
        setPaces([]);
        setSongs([]);
        setAppMode('planning');
      }
    },
    [],
  );

  const handleLoadGpxFile = useCallback((file: File) => {
    setGpxInput(file);
    setGpxFileName(file.name);
    setPaces([]);
    setSongs([]);
    setAppMode('planning');
  }, []);

  const handleLoadGpxContent = useCallback((content: string, name: string) => {
    setGpxInput(content);
    setGpxFileName(name);
    setPaces([]);
    setSongs([]);
    setAppMode('planning');
  }, []);

  const handleBackToHome = useCallback(() => {
    setGpxInput(null);
    setGpxFileName('');
    setPaces([]);
    setSongs([]);
    setSelectedPlaylistId(null);
    setAppMode('start');
    refreshSavedRoutes();
  }, [refreshSavedRoutes]);

  const handleOpenCoach = useCallback(() => {
    setAppMode('coach');
  }, []);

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
      setGpxInput(file);
      setGpxFileName(file.name);
      setPaces([]);
      setSongs([]);
    }
  }, []);

  return (
    <div className="app">
      {/* Header */}
      <header className="app-header">
        <div className="header-left">
          {appMode !== 'start' && (
            <button className="btn-back-home" onClick={handleBackToHome}>
              &larr; Home
            </button>
          )}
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

      {appMode === 'start' ? (
        <StartScreen
          isAuthenticated={isAuthenticated}
          onLogin={login}
          onLogout={logout}
          onLoadGpxFile={handleLoadGpxFile}
          onLoadGpxContent={handleLoadGpxContent}
          savedRoutes={savedRoutes}
          onDeleteRoute={handleDeleteRoute}
          onOpenCoach={handleOpenCoach}
        />
      ) : appMode === 'planning' ? (
        /* Main content - planning mode */
        <div className="app-layout">
          {/* Left panel */}
          <aside className="panel panel-left">
            {/* File upload */}
            <div
              className={`file-upload-zone ${isDraggingOver ? 'file-upload-zone-active' : ''} ${gpxInput ? 'file-upload-zone-has-file' : ''}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {gpxInput ? (
                <div className="file-upload-info">
                  <span className="file-upload-filename">{gpxFileName}</span>
                  {totalDistanceKm > 0 && (
                    <span className="file-upload-distance">
                      {totalDistanceKm.toFixed(2)} km
                    </span>
                  )}
                  <button
                    className="btn-small btn-change-file"
                    onClick={() => {
                      setGpxInput(null);
                      setGpxFileName('');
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
                trackPoints={trackPoints.length > 0 ? trackPoints : undefined}
              />
            )}
          </aside>

          {/* Center area */}
          <main className="panel panel-center">
            {trackPoints.length > 0 && (
              <MapViewSwitcher activeView={mapViewMode} onChange={setMapViewMode} />
            )}

            <div className="map-container" key={mapViewMode}>
              <div className="view-fade-wrapper">
                {mapViewMode === 'linear' ? (
                  <LinearRouteView
                    trackPoints={trackPoints}
                    placements={placements}
                    totalDistance={totalDistance}
                    segments={segments.length > 0 ? segments : undefined}
                  />
                ) : (
                  <div style={{ position: 'relative', height: '100%' }}>
                    <RouteMap
                      trackPoints={trackPoints}
                      waypoints={waypoints}
                      songPlacements={placements.length > 0 ? placements : undefined}
                      segments={segments.length > 0 ? segments : undefined}
                      tileLayerUrl={tileLayer}
                      showTiles={mapViewMode === 'map'}
                    />
                    {mapViewMode === 'map' && trackPoints.length > 0 && (
                      <MapLayerControl tileLayer={tileLayer} onChangeTileLayer={setTileLayer} />
                    )}
                  </div>
                )}
              </div>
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
                    <div className="playlist-actions">
                      <button
                        className="btn-small btn-change-playlist"
                        onClick={() => {
                          setSongs([]);
                          setSelectedPlaylistId(null);
                        }}
                      >
                        Choose different playlist
                      </button>
                      <button
                        className="btn-small btn-sync"
                        onClick={handleSyncToSpotify}
                        disabled={syncing || !selectedPlaylistId}
                      >
                        {syncing ? 'Syncing...' : syncStatus === 'success' ? 'Synced!' : syncStatus === 'error' ? 'Sync failed' : 'Sync to Spotify'}
                      </button>
                    </div>
                    <SongSearch
                      token={token}
                      existingSongIds={existingSongIds}
                      onAdd={handleAddSong}
                    />
                    <SongList
                      songs={songs}
                      placements={placements.length > 0 ? placements : undefined}
                      onReorder={handleReorderSongs}
                      onDelete={handleDeleteSong}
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
      ) : (
        <CoachScreen />
      )}
    </div>
  );
}

export default App;
