import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';

import ElevationProfile from '../Map/ElevationProfile.tsx';
import LinearRouteView from '../Map/LinearRouteView.tsx';
import MapLayerControl, { TILE_LAYERS } from '../Map/MapLayerControl.tsx';
import RouteMap from '../Map/RouteMap.tsx';
import SongStrip from '../Map/SongStrip.tsx';
import Icon from '../ui/Icon.tsx';
import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import Stat from '../ui/Stat.tsx';

import { useRace } from '../../state/RaceStore.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
import {
  daysUntil,
  formatMinutesSeconds,
  formatShortDate,
  formatWeekdayShortDate,
} from '../../utils/raceDates.ts';
import type { StationKind } from '../../utils/raceSchedule.ts';
import type { RouteData } from '../../services/storage.ts';
import type { MapViewMode } from '../../types/index.ts';

import './RouteScreen.css';

const EXAMPLE_ROUTE_URL = '/examplemaps/helsinkihalf2026.gpx';
const EXAMPLE_ROUTE_NAME = 'Helsinki Half Marathon 2026';

const VIEW_OPTIONS: SegmentedOption<MapViewMode>[] = [
  { value: 'map', label: 'Map', icon: 'map' },
  { value: 'routeOnly', label: 'Route', icon: 'activity' },
  { value: 'linear', label: 'Linear', icon: 'list' },
];

const KIND_LABEL: Record<StationKind, string> = {
  drink: 'Drink station',
  cheer: 'Cheering point',
  startFinish: 'Start / finish',
  other: 'Waypoint',
};

/** 'Helsinki Half Marathon' plus this reads as one sentence. */
function describeCountdown(raceDateIso: string): string {
  const days = daysUntil(raceDateIso);
  if (days === null) return 'Race date not set';
  if (days > 1) return `${days} days to go`;
  if (days === 1) return 'Tomorrow';
  if (days === 0) return 'Race day';
  if (days === -1) return 'Yesterday';
  return `${Math.abs(days)} days ago`;
}

/** Station splits are minutes for a half, but a slow marathon needs hours. */
function formatElapsed(seconds: number): string {
  return seconds >= 3600 ? formatTotalTime(seconds) : formatMinutesSeconds(seconds);
}

function isGpxFile(file: File): boolean {
  return file.name.toLowerCase().endsWith('.gpx') || file.type === 'application/gpx+xml';
}

/**
 * One saved route. The row is a single wide button rather than a card with a
 * small "load" link, so loading a route is a thumb-anywhere action; deleting
 * needs a second tap to confirm because there is no undo.
 */
function SavedRouteRow({
  route,
  onLoad,
  onDelete,
}: {
  route: RouteData;
  onLoad: (route: RouteData) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const [armed, setArmed] = useState(false);

  const remove = () => {
    onDelete(route.id).catch(() => {
      // Deleting is best effort; a failure just leaves the row in place.
      setArmed(false);
    });
  };

  return (
    <li className="route-row">
      <button type="button" className="route-row-main" onClick={() => onLoad(route)}>
        <span className="route-row-name truncate">{route.name}</span>
        <span className="route-row-meta num">
          {route.distanceKm > 0 ? `${route.distanceKm.toFixed(2)} km` : 'Distance pending'}
          {' · '}
          {formatShortDate(route.createdAt.slice(0, 10))}
        </span>
      </button>

      {armed ? (
        <>
          <button type="button" className="btn btn-sm btn-danger" onClick={remove}>
            Delete
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={() => setArmed(false)}
            aria-label={`Keep ${route.name}`}
          >
            <Icon name="close" size={18} />
          </button>
        </>
      ) : (
        <button
          type="button"
          className="btn-icon"
          onClick={() => setArmed(true)}
          aria-label={`Delete ${route.name}`}
        >
          <Icon name="trash" size={18} />
        </button>
      )}
    </li>
  );
}

/**
 * First run: there is no course yet, so this screen only asks for one. The
 * race name and countdown come first so the app feels like it is already
 * planning the runner's own race.
 */
function RouteSetup() {
  const {
    setup,
    savedRoutes,
    gpxLoading,
    gpxError,
    loadGpxFile,
    loadGpxContent,
    loadSavedRoute,
    deleteSavedRoute,
  } = useRace();

  const [dragging, setDragging] = useState(false);
  const [exampleLoading, setExampleLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const readFile = useCallback(
    (file: File) => {
      setLoadError(null);
      loadGpxFile(file).catch(() => {
        setLoadError('That file could not be read. Try another .gpx file.');
      });
    },
    [loadGpxFile],
  );

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Clearing the value lets the same file be picked again after an error.
    event.target.value = '';
    if (file) readFile(file);
  };

  const onDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(true);
  };

  const onDragLeave = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (!file) return;
    if (!isGpxFile(file)) {
      setLoadError('Routes have to be .gpx files.');
      return;
    }
    readFile(file);
  };

  const loadExampleRoute = useCallback(async () => {
    setExampleLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(EXAMPLE_ROUTE_URL);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const content = await response.text();
      loadGpxContent(content, EXAMPLE_ROUTE_NAME);
    } catch {
      setLoadError(
        'The Helsinki Half route could not be loaded. Check your connection and try again.',
      );
    } finally {
      setExampleLoading(false);
    }
  }, [loadGpxContent]);

  const message = gpxError ?? loadError;

  return (
    <>
      <section className="card route-hero">
        <p className="route-hero-eyebrow">Your race</p>
        <h2 className="route-hero-title">{setup.raceName || 'Your next race'}</h2>
        <p className="route-hero-countdown num">
          {describeCountdown(setup.raceDateIso)} ·{' '}
          {formatWeekdayShortDate(setup.raceDateIso)}
        </p>
        <p className="card-note">
          Start with the course. Once the route is in, pace, music and fuel all line
          up against it kilometre by kilometre.
        </p>
      </section>

      <label
        className={`route-drop ${dragging ? 'route-drop-active' : ''}`}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
      >
        <input
          className="visually-hidden"
          type="file"
          accept=".gpx"
          onChange={onFileChange}
        />
        <Icon name="upload" size={30} className="route-drop-icon" />
        <span className="route-drop-title">Upload a GPX route</span>
        <span className="route-drop-text">
          Tap to pick a file from this phone, or drag one in on a computer
        </span>
      </label>

      <button
        type="button"
        className="btn btn-block"
        onClick={() => void loadExampleRoute()}
        disabled={exampleLoading || gpxLoading}
      >
        <Icon name="flag" size={18} />
        {exampleLoading ? 'Loading route…' : 'Use the Helsinki Half 2026 route'}
      </button>

      {gpxLoading && <p className="spinner-text">Reading the route…</p>}

      {message && (
        <div className="notice notice-danger">
          <Icon name="alert" size={18} className="notice-icon" />
          <span>{message}</span>
        </div>
      )}

      <div className="section-label">
        <span>Your routes</span>
        {savedRoutes.length > 0 && <span className="num">{savedRoutes.length}</span>}
      </div>

      {savedRoutes.length === 0 ? (
        <div className="card empty-state">
          <Icon name="map" size={30} className="empty-state-icon" />
          <p className="empty-state-title">No routes saved yet</p>
          <p className="empty-state-text">
            Every route you load is kept on this device, so you can pick the course
            back up on your next run through the plan.
          </p>
        </div>
      ) : (
        <ul className="card card-flush route-list">
          {savedRoutes.map((route) => (
            <SavedRouteRow
              key={route.id}
              route={route}
              onLoad={loadSavedRoute}
              onDelete={deleteSavedRoute}
            />
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * The loaded course: map first, then the numbers that decide race morning —
 * how far, how hilly, where the drinks are and when the finish arrives.
 */
function RouteOverview() {
  const {
    routeName,
    trackPoints,
    waypoints,
    segments,
    stations,
    stationTimings,
    totalDistanceKm,
    totalDistanceMeters,
    elevationsPerKm,
    finishSeconds,
    avgPaceMinPerKm,
    placements,
    clearRoute,
  } = useRace();

  const [view, setView] = useState<MapViewMode>('map');
  const [tileLayer, setTileLayer] = useState<string>(TILE_LAYERS[0].url);
  const [fullscreen, setFullscreen] = useState(false);
  const [layerSheetOpen, setLayerSheetOpen] = useState(false);

  const elevation = useMemo(
    () =>
      elevationsPerKm.reduce(
        (totals, km) => ({ gain: totals.gain + km.gain, loss: totals.loss + km.loss }),
        { gain: 0, loss: 0 },
      ),
    [elevationsPerKm],
  );

  const drinkCount = useMemo(
    () => stations.filter((station) => station.kind === 'drink').length,
    [stations],
  );

  const gelCount = useMemo(
    () => stations.filter((station) => station.hasGel).length,
    [stations],
  );

  // The fullscreen map covers the tab bar, so there has to be a keyboard way
  // out too. The layer sheet owns Escape while it is open.
  useEffect(() => {
    if (!fullscreen || layerSheetOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [fullscreen, layerSheetOpen]);

  return (
    <>
      <div className="section-label">
        <span className="truncate">{routeName || 'Route'}</span>
        <span className="num">{totalDistanceKm.toFixed(2)} km</span>
      </div>

      <Segmented
        options={VIEW_OPTIONS}
        value={view}
        onChange={setView}
        ariaLabel="Route view"
      />

      <div className={`map-panel ${fullscreen ? 'map-panel-full' : ''}`}>
        {view === 'linear' ? (
          <LinearRouteView
            trackPoints={trackPoints}
            placements={placements}
            totalDistance={totalDistanceMeters}
            segments={segments.length > 0 ? segments : undefined}
          />
        ) : (
          <RouteMap
            trackPoints={trackPoints}
            waypoints={waypoints}
            stations={stations}
            songPlacements={placements.length > 0 ? placements : undefined}
            segments={segments.length > 0 ? segments : undefined}
            tileLayerUrl={tileLayer}
            showTiles={view === 'map'}
            resizeSignal={fullscreen}
          />
        )}

        <div className="map-panel-controls">
          {fullscreen ? (
            <button
              type="button"
              className="btn btn-sm route-map-close"
              onClick={() => setFullscreen(false)}
            >
              <Icon name="close" size={16} />
              Close
            </button>
          ) : (
            <button
              type="button"
              className="map-fab"
              onClick={() => setFullscreen(true)}
              aria-label="Expand map to full screen"
            >
              <Icon name="plus" size={18} />
            </button>
          )}

          {view === 'map' && (
            <MapLayerControl
              tileLayer={tileLayer}
              onChangeTileLayer={setTileLayer}
              onOpenChange={setLayerSheetOpen}
            />
          )}
        </div>
      </div>

      {/* The linear view carries its own strip, so this would be a second copy
          of the same thing. */}
      {view !== 'linear' &&
        (placements.length > 0 ? (
          <SongStrip placements={placements} totalDistance={totalDistanceMeters} />
        ) : (
          <p className="card-note route-song-hint">
            <Icon name="music" size={16} className="route-song-hint-icon" />
            Import a playlist on the Music tab to colour the route by song.
          </p>
        ))}

      <div className="stat-grid route-stats">
        <Stat label="Distance" value={`${totalDistanceKm.toFixed(2)} km`} />
        <Stat
          label="Elevation"
          value={`↑ ${Math.round(elevation.gain)} m`}
          sub={`↓ ${Math.round(elevation.loss)} m`}
        />
        <Stat
          label="Aid stations"
          value={`${drinkCount}`}
          sub={gelCount > 0 ? `${gelCount} with gel` : undefined}
          tone="water"
        />
        <Stat
          label="Finish"
          value={formatTotalTime(finishSeconds)}
          sub={`${formatPace(avgPaceMinPerKm)} /km`}
          tone="accent"
        />
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Elevation</h2>
          <span className="card-hint num">
            ↑ {Math.round(elevation.gain)} m · ↓ {Math.round(elevation.loss)} m
          </span>
        </div>
        <ElevationProfile trackPoints={trackPoints} />
      </section>

      {stations.length > 0 && (
        <section className="card card-flush">
          <div className="card-header route-card-head">
            <h2 className="card-title">Aid stations</h2>
            <span className="card-hint num">{drinkCount} with drinks</span>
          </div>
          <ul className="route-stations">
            {stationTimings.map(({ station, elapsedSeconds, clockTime }) => (
              <li
                key={station.id}
                className={`route-station route-station-${station.kind}`}
              >
                <span
                  className="route-station-km num"
                  title={
                    station.distanceFromLabel
                      ? undefined
                      : 'Matched to the nearest point on the route'
                  }
                >
                  {station.distanceFromLabel ? '' : '≈ '}
                  {(station.distance / 1000).toFixed(1)} km
                </span>

                <span className="route-station-main">
                  <span className="route-station-name truncate">
                    {station.name || KIND_LABEL[station.kind]}
                  </span>
                  <span className="route-station-tags">
                    <span className="truncate">{KIND_LABEL[station.kind]}</span>
                    {station.hasGel && <span className="route-station-gel">Gel</span>}
                  </span>
                </span>

                <span className="route-station-when">
                  <span className="route-station-elapsed num">
                    {formatElapsed(elapsedSeconds)}
                  </span>
                  {clockTime && (
                    <span className="route-station-clock num">{clockTime}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <button type="button" className="btn btn-ghost btn-block" onClick={clearRoute}>
        <Icon name="upload" size={18} />
        Change route
      </button>
    </>
  );
}

/**
 * The Route tab. It is the app's front door: with no course loaded it is the
 * upload screen, and with one loaded it is the course briefing every other tab
 * is measured against.
 */
export default function RouteScreen() {
  const { hasRoute } = useRace();
  return hasRoute ? <RouteOverview /> : <RouteSetup />;
}
