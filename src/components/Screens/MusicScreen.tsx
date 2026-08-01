import { useMemo, useState, type ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import PlaylistBrowser from '../Playlist/PlaylistBrowser.tsx';
import PlaylistMixer from '../Playlist/PlaylistMixer.tsx';
import SongList from '../Playlist/SongList.tsx';
import SongSearch from '../Playlist/SongSearch.tsx';
import TempoCard from '../Playlist/TempoCard.tsx';
import SpotifyLogin from '../SpotifyAuth/SpotifyLogin.tsx';
import {
  buildSongTempos,
  countInSync,
  countRated,
} from '../Playlist/songTempo.ts';
import { useBpmAnalysis } from '../../hooks/useBpmAnalysis.ts';
import { useRace, type SyncStatus } from '../../state/RaceStore.tsx';
import { formatTotalTime } from '../../utils/pace.ts';
import { formatDurationWords } from '../../utils/raceDates.ts';
import './MusicScreen.css';

type MusicView = 'playlist' | 'mix';

/**
 * Translation keys rather than labels, so the button follows the language. Kept
 * `as const` so each value stays a literal and `t()` can still type-check it.
 */
const SYNC_LABEL_KEY = {
  idle: 'music.sync.idle',
  syncing: 'music.sync.syncing',
  success: 'music.sync.success',
  error: 'common.tryAgain',
} as const satisfies Record<SyncStatus, string>;

/**
 * A music/race gap smaller than this is noise, not a finding. Half a minute is
 * about the point where a runner would notice the silence.
 */
const COVERAGE_TOLERANCE_SECONDS = 30;

/**
 * Playlist duration against race duration. This is the question the tab exists
 * to answer — "does my music last as long as I do?" — so it gets a bar, a
 * plain-language sentence and an icon, rather than colour alone.
 */
function CoverageMeter({
  playlistSeconds,
  raceSeconds,
}: {
  playlistSeconds: number;
  raceSeconds: number;
}) {
  const { t } = useTranslation();

  if (raceSeconds <= 0) {
    return <p className="card-note">{t('music.coverage.noTarget')}</p>;
  }

  const shortfall = raceSeconds - playlistSeconds;
  const covers = shortfall <= COVERAGE_TOLERANCE_SECONDS;
  const fillPercent = Math.min(100, (playlistSeconds / raceSeconds) * 100);

  let sentence: ReactNode;
  if (shortfall > COVERAGE_TOLERANCE_SECONDS) {
    // Rounded before formatting: formatTotalTime renders a fractional 59.7s as
    // ":60".
    sentence = (
      <Trans
        i18nKey="music.coverage.short"
        values={{
          playlist: formatTotalTime(Math.round(playlistSeconds)),
          race: formatTotalTime(Math.round(raceSeconds)),
          silence: formatDurationWords(shortfall),
        }}
        components={{ num: <span className="num" /> }}
      />
    );
  } else if (-shortfall > COVERAGE_TOLERANCE_SECONDS) {
    sentence = t('music.coverage.spare', {
      spare: formatDurationWords(-shortfall),
    });
  } else {
    sentence = t('music.coverage.exact');
  }

  return (
    <div className="coverage">
      <div className="coverage-bar" aria-hidden="true">
        <div
          className={`coverage-fill ${covers ? 'coverage-fill-ok' : 'coverage-fill-short'}`}
          style={{ width: `${fillPercent}%` }}
        />
      </div>
      <p
        className={`coverage-line ${covers ? 'coverage-line-ok' : 'coverage-line-short'}`}
      >
        <Icon
          name={covers ? 'check' : 'alert'}
          size={16}
          className="coverage-icon"
        />
        <span>{sentence}</span>
      </p>
    </div>
  );
}

/** Spotify's Developer Terms require visible attribution wherever their data shows. */
function SpotifyAttribution() {
  const { t } = useTranslation();

  return (
    <p className="card-note music-attribution">
      <Icon name="spotify" size={14} className="music-attribution-icon" />
      {t('music.attribution')}
    </p>
  );
}

/**
 * The Music tab. Three states in sequence: connect the account, pick a
 * playlist, then work on the running order the race will actually hear.
 */
export default function MusicScreen() {
  const { t } = useTranslation();
  const {
    token,
    isAuthenticated,
    isRestoringAuth,
    authError,
    login,
    logout,
    songs,
    playlistName,
    placements,
    finishSeconds,
    hasRoute,
    selectPlaylist,
    clearPlaylist,
    moveSong,
    deleteSong,
    addSong,
    syncStatus,
    syncError,
    syncToSpotify,
    paces,
    avgPaceMinPerKm,
    cadenceTarget,
    cadenceTargetForPace,
  } = useRace();

  const [view, setView] = useState<MusicView>('playlist');
  const bpmAnalysis = useBpmAnalysis(songs);

  const musicViews = useMemo<SegmentedOption<MusicView>[]>(
    () => [
      { value: 'playlist', label: t('music.views.playlist'), icon: 'list' },
      { value: 'mix', label: t('music.views.mix'), icon: 'activity' },
    ],
    [t],
  );

  const tempos = useMemo(
    () =>
      buildSongTempos({
        songs,
        placements,
        paces,
        avgPaceMinPerKm,
        results: bpmAnalysis.results,
        targetForPace: cadenceTargetForPace,
      }),
    [songs, placements, paces, avgPaceMinPerKm, bpmAnalysis.results, cadenceTargetForPace],
  );

  const existingSongIds = useMemo(
    () => new Set(songs.map((song) => song.id)),
    [songs],
  );

  const playlistSeconds = useMemo(
    () => songs.reduce((total, song) => total + song.durationMs, 0) / 1000,
    [songs],
  );

  // --- State A: no Spotify session -------------------------------------
  if (!isAuthenticated || !token) {
    return (
      <div className="music-screen">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">{t('music.signIn.title')}</h2>
          </div>
          <p className="card-note">{t('music.signIn.note')}</p>
          <ul className="music-perks">
            <li className="music-perk">
              <Icon name="music" size={16} className="music-perk-icon" />
              {t('music.signIn.perkImport')}
            </li>
            <li className="music-perk">
              <Icon name="flag" size={16} className="music-perk-icon" />
              {t('music.signIn.perkPlacement')}
            </li>
            <li className="music-perk">
              <Icon name="sync" size={16} className="music-perk-icon" />
              {t('music.signIn.perkSave')}
            </li>
          </ul>
          <SpotifyLogin
            isAuthenticated={false}
            onLogin={login}
            onLogout={logout}
            isRestoring={isRestoringAuth}
            block
          />
          {authError && (
            <p className="error-text music-auth-error">{t(authError)}</p>
          )}
        </section>
        <SpotifyAttribution />
      </div>
    );
  }

  const viewSwitch = (
    <Segmented
      options={musicViews}
      value={view}
      onChange={setView}
      ariaLabel={t('music.views.ariaLabel')}
    />
  );

  // --- The mixer, which needs no imported playlist ----------------------
  if (view === 'mix') {
    return (
      <div className="music-screen">
        {viewSwitch}
        <PlaylistMixer
          token={token}
          cadenceTarget={cadenceTarget}
          finishSeconds={finishSeconds}
        />
        <SpotifyAttribution />
      </div>
    );
  }

  // --- State B: connected, nothing imported yet -------------------------
  if (songs.length === 0) {
    return (
      <div className="music-screen">
        {viewSwitch}
        <PlaylistBrowser token={token} onSelectPlaylist={selectPlaylist} />
        <SpotifyAttribution />
      </div>
    );
  }

  // --- State C: a playlist to work on ----------------------------------
  return (
    <div className="music-screen">
      {viewSwitch}
      <section className="card">
        <div className="card-header">
          <h2 className="card-title truncate">
            {playlistName ?? t('music.yourPlaylist')}
          </h2>
          <span className="card-hint num">
            {t('common.songCount', { count: songs.length })}
          </span>
        </div>

        <CoverageMeter
          playlistSeconds={playlistSeconds}
          raceSeconds={finishSeconds}
        />

        {!hasRoute && (
          <div className="notice music-notice">
            <Icon name="info" size={16} className="notice-icon" />
            {t('music.noRouteNotice')}
          </div>
        )}
      </section>

      <section className="card">
        <div className="music-actions">
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => {
              void syncToSpotify();
            }}
            disabled={syncStatus === 'syncing'}
          >
            <Icon
              name={syncStatus === 'success' ? 'check' : 'sync'}
              size={18}
              className={
                syncStatus === 'syncing' ? 'music-sync-icon-spinning' : undefined
              }
            />
            {t(SYNC_LABEL_KEY[syncStatus])}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={clearPlaylist}
          >
            {t('music.changePlaylist')}
          </button>
        </div>
        {syncError && <p className="error-text music-error">{t(syncError)}</p>}
        <p className="card-note music-actions-note">{t('music.syncNote')}</p>
      </section>

      <TempoCard
        analysis={bpmAnalysis}
        target={cadenceTarget}
        inSyncCount={countInSync(tempos)}
        ratedCount={countRated(tempos)}
      />

      <SongList
        songs={songs}
        placements={placements}
        finishSeconds={finishSeconds}
        tempos={tempos}
        onMove={moveSong}
        onDelete={deleteSong}
      />

      <SongSearch
        token={token}
        existingSongIds={existingSongIds}
        cadenceTarget={cadenceTarget}
        avgPaceMinPerKm={avgPaceMinPerKm}
        onAdd={addSong}
      />

      <SpotifyAttribution />
    </div>
  );
}
