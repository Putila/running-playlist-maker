import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import ElevationProfile from '../Map/ElevationProfile.tsx';
import LinearRouteView from '../Map/LinearRouteView.tsx';
import MapLayerControl, { TILE_LAYERS } from '../Map/MapLayerControl.tsx';
import RouteMap from '../Map/RouteMap.tsx';
import SongStrip from '../Map/SongStrip.tsx';
import Icon from '../ui/Icon.tsx';
import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import Stat from '../ui/Stat.tsx';

import { useRace } from '../../state/RaceStore.tsx';
import { formatDecimal, formatInteger } from '../../utils/locale.ts';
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

const KIND_LABEL_KEY = {
  drink: 'route.stationKind.drink',
  cheer: 'route.stationKind.cheer',
  startFinish: 'route.stationKind.startFinish',
  other: 'route.stationKind.other',
} as const satisfies Record<StationKind, string>;

/**
 * 'Helsinki Half Marathon' plus this reads as one sentence.
 *
 * The forward-looking phrasings come from the shared namespace: the top bar
 * subtitle already says exactly the same thing, and two copies of "Race day"
 * would drift apart in translation.
 */
function describeCountdown(t: TFunction, raceDateIso: string): string {
  const days = daysUntil(raceDateIso);
  if (days === null) return t('route.countdown.notSet');
  if (days > 1) return t('setup.daysToGo', { count: days });
  if (days === 1) return t('shell.subtitle.tomorrow');
  if (days === 0) return t('shell.subtitle.raceDay');
  if (days === -1) return t('route.countdown.yesterday');
  return t('route.countdown.daysAgo', { count: Math.abs(days) });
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
  const { t } = useTranslation();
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
          {route.distanceKm > 0
            ? `${formatDecimal(route.distanceKm, 2)} ${t('common.km')}`
            : t('route.setup.distancePending')}
          {' · '}
          {formatShortDate(route.createdAt.slice(0, 10))}
        </span>
      </button>

      {armed ? (
        <>
          <button type="button" className="btn btn-sm btn-danger" onClick={remove}>
            {t('common.delete')}
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={() => setArmed(false)}
            aria-label={t('route.setup.keepAria', { name: route.name })}
          >
            <Icon name="close" size={18} />
          </button>
        </>
      ) : (
        <button
          type="button"
          className="btn-icon"
          onClick={() => setArmed(true)}
          aria-label={t('route.setup.deleteAria', { name: route.name })}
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
  const { t } = useTranslation();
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
        setLoadError(t('route.setup.unreadableFile'));
      });
    },
    [loadGpxFile, t],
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
      setLoadError(t('route.setup.notGpx'));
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
      setLoadError(t('route.setup.exampleFailed'));
    } finally {
      setExampleLoading(false);
    }
  }, [loadGpxContent, t]);

  const message = gpxError ?? loadError;

  return (
    <>
      <section className="card route-hero">
        <p className="route-hero-eyebrow">{t('route.setup.eyebrow')}</p>
        <h2 className="route-hero-title">
          {setup.raceName || t('route.setup.untitledRace')}
        </h2>
        <p className="route-hero-countdown num">
          {describeCountdown(t, setup.raceDateIso)} ·{' '}
          {formatWeekdayShortDate(setup.raceDateIso)}
        </p>
        <p className="card-note">{t('route.setup.intro')}</p>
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
        <span className="route-drop-title">{t('route.setup.dropTitle')}</span>
        <span className="route-drop-text">{t('route.setup.dropHint')}</span>
      </label>

      <button
        type="button"
        className="btn btn-block"
        onClick={() => void loadExampleRoute()}
        disabled={exampleLoading || gpxLoading}
      >
        <Icon name="flag" size={18} />
        {exampleLoading
          ? t('route.setup.exampleLoading')
          : t('route.setup.example')}
      </button>

      {gpxLoading && <p className="spinner-text">{t('route.setup.reading')}</p>}

      {message && (
        <div className="notice notice-danger">
          <Icon name="alert" size={18} className="notice-icon" />
          <span>{message}</span>
        </div>
      )}

      <div className="section-label">
        <span>{t('route.setup.savedTitle')}</span>
        {savedRoutes.length > 0 && (
          <span className="num">{formatInteger(savedRoutes.length)}</span>
        )}
      </div>

      {savedRoutes.length === 0 ? (
        <div className="card empty-state">
          <Icon name="map" size={30} className="empty-state-icon" />
          <p className="empty-state-title">{t('route.setup.emptyTitle')}</p>
          <p className="empty-state-text">{t('route.setup.emptyText')}</p>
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
  const { t } = useTranslation();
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

  const viewOptions = useMemo<SegmentedOption<MapViewMode>[]>(
    () => [
      { value: 'map', label: t('route.view.map'), icon: 'map' },
      { value: 'routeOnly', label: t('route.view.routeOnly'), icon: 'activity' },
      { value: 'linear', label: t('route.view.linear'), icon: 'list' },
    ],
    [t],
  );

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
        <span className="truncate">{routeName || t('route.overview.untitled')}</span>
        <span className="num">
          {formatDecimal(totalDistanceKm, 2)} {t('common.km')}
        </span>
      </div>

      <Segmented
        options={viewOptions}
        value={view}
        onChange={setView}
        ariaLabel={t('route.view.label')}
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
              {t('common.close')}
            </button>
          ) : (
            <button
              type="button"
              className="map-fab"
              onClick={() => setFullscreen(true)}
              aria-label={t('route.overview.fullscreenAria')}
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
            {t('route.overview.songHint', { tab: t('nav.music') })}
          </p>
        ))}

      <div className="stat-grid route-stats">
        <Stat
          label={t('route.overview.distance')}
          value={`${formatDecimal(totalDistanceKm, 2)} ${t('common.km')}`}
        />
        <Stat
          label={t('route.overview.elevation')}
          value={`↑ ${formatInteger(elevation.gain)} m`}
          sub={`↓ ${formatInteger(elevation.loss)} m`}
        />
        <Stat
          label={t('route.overview.aidStations')}
          value={formatInteger(drinkCount)}
          sub={
            gelCount > 0
              ? t('route.overview.withGel', { count: gelCount })
              : undefined
          }
          tone="water"
        />
        <Stat
          label={t('route.overview.finish')}
          value={formatTotalTime(finishSeconds)}
          sub={`${formatPace(avgPaceMinPerKm)} ${t('common.perKm')}`}
          tone="accent"
        />
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">{t('route.overview.elevationTitle')}</h2>
          <span className="card-hint num">
            ↑ {formatInteger(elevation.gain)} m · ↓ {formatInteger(elevation.loss)} m
          </span>
        </div>
        <ElevationProfile trackPoints={trackPoints} />
      </section>

      {stations.length > 0 && (
        <section className="card card-flush">
          <div className="card-header route-card-head">
            <h2 className="card-title">{t('route.overview.stationsTitle')}</h2>
            <span className="card-hint num">
              {t('route.overview.withDrinks', { count: drinkCount })}
            </span>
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
                      : t('route.overview.approxTitle')
                  }
                >
                  {station.distanceFromLabel ? '' : '≈ '}
                  {formatDecimal(station.distance / 1000, 1)} {t('common.km')}
                </span>

                <span className="route-station-main">
                  <span className="route-station-name truncate">
                    {station.name || t(KIND_LABEL_KEY[station.kind])}
                  </span>
                  <span className="route-station-tags">
                    <span className="truncate">{t(KIND_LABEL_KEY[station.kind])}</span>
                    {station.hasGel && (
                      <span className="route-station-gel">
                        {t('route.overview.gel')}
                      </span>
                    )}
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
        {t('route.overview.changeRoute')}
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
