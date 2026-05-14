import { useState, useCallback, useRef } from 'react';
import type { RouteData } from '../../services/storage.ts';
import SavedRouteCard from './SavedRouteCard.tsx';

interface StartScreenProps {
  isAuthenticated: boolean;
  onLogin: () => void;
  onLogout: () => void;
  onLoadGpxFile: (file: File) => void;
  onLoadGpxContent: (content: string, name: string) => void;
  savedRoutes: RouteData[];
  onDeleteRoute: (id: string) => void;
  onOpenCoach: () => void;
}

export default function StartScreen({
  isAuthenticated,
  onLogin,
  onLogout,
  onLoadGpxFile,
  onLoadGpxContent,
  savedRoutes,
  onDeleteRoute,
  onOpenCoach,
}: StartScreenProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [loadingExample, setLoadingExample] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);

      const file = e.dataTransfer.files?.[0];
      if (file && (file.name.endsWith('.gpx') || file.type === 'application/gpx+xml')) {
        onLoadGpxFile(file);
      }
    },
    [onLoadGpxFile],
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) {
        onLoadGpxFile(file);
      }
    },
    [onLoadGpxFile],
  );

  const handleTryExample = useCallback(async () => {
    setLoadingExample(true);
    try {
      const response = await fetch('/examplemaps/helsinkihalf2026.gpx');
      if (!response.ok) throw new Error('Failed to fetch example route');
      const content = await response.text();
      onLoadGpxContent(content, 'Helsinki Half Marathon 2026');
    } catch {
      // Silently fail - user can try again
    } finally {
      setLoadingExample(false);
    }
  }, [onLoadGpxContent]);

  const handleLoadSavedRoute = useCallback(
    (route: RouteData) => {
      onLoadGpxContent(route.gpxContent, route.name);
    },
    [onLoadGpxContent],
  );

  return (
    <div className="start-screen">
      {/* Hero section */}
      <div className="start-hero">
        <h1 className="start-hero-title">Running Playlist Maker</h1>
        <p className="start-hero-subtitle">Map your music to your running route</p>

        <div className="start-hero-spotify">
          {isAuthenticated ? (
            <button className="btn-spotify btn-spotify-connected" onClick={onLogout}>
              <SpotifyIcon />
              Connected to Spotify
            </button>
          ) : (
            <button className="btn-spotify" onClick={onLogin}>
              <SpotifyIcon />
              Connect to Spotify
            </button>
          )}
        </div>
      </div>

      {/* Two-column sections */}
        <div className="start-sections">
          {/* Left: Upload Route */}
          <div className="start-section">
            <h2 className="start-section-title">Upload Route</h2>
          <div
            className={`start-upload-zone ${isDragging ? 'start-upload-zone-active' : ''}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".gpx"
              onChange={handleFileChange}
              className="file-upload-input"
            />
            <div className="start-upload-zone-icon">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
            </div>
            <span className="start-upload-zone-text">
              Drop a GPX file here or click to browse
            </span>
            <span className="start-upload-zone-hint">
              Supports .gpx route files
            </span>
          </div>
          <button
            className="btn-small btn-try-example"
            onClick={handleTryExample}
            disabled={loadingExample}
          >
            {loadingExample ? 'Loading...' : 'Or try an example route'}
          </button>
        </div>

        {/* Right: Saved Routes */}
          <div className="start-section">
            <h2 className="start-section-title">Your Routes</h2>
            <div className="start-routes-list">
            {savedRoutes.length === 0 ? (
              <div className="start-routes-empty">
                <p>No saved routes yet</p>
                <p className="start-routes-empty-hint">
                  Upload a GPX file to get started. Your routes will be saved here for quick access.
                </p>
              </div>
            ) : (
              savedRoutes.map((route) => (
                <SavedRouteCard
                  key={route.id}
                  route={route}
                  onLoad={handleLoadSavedRoute}
                  onDelete={onDeleteRoute}
                />
              ))
            )}
          </div>
        </div>

        <div className="start-section start-coach-section">
          <h2 className="start-section-title">Running Coach</h2>
          <div className="start-coach-card">
            <p className="start-coach-copy">
              Set a goal race, add your current mileage and pace, and get a week-by-week training plan.
            </p>
            <ul className="start-coach-list">
              <li>Goal event type, date, and target time</li>
              <li>Weekly mileage, long run, and easy pace</li>
              <li>Plan summary with key workouts</li>
            </ul>
            <button className="btn-small btn-coach" onClick={onOpenCoach}>
              Open Running Coach
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SpotifyIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="currentColor"
      style={{ flexShrink: 0 }}
    >
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
    </svg>
  );
}
