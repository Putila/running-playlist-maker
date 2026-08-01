import { useMemo, useState, type ReactNode } from 'react';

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

const MUSIC_VIEWS: SegmentedOption<MusicView>[] = [
  { value: 'playlist', label: 'Playlist', icon: 'list' },
  { value: 'mix', label: 'Mix by BPM', icon: 'activity' },
];

const SYNC_LABEL: Record<SyncStatus, string> = {
  idle: 'Save order to Spotify',
  syncing: 'Saving…',
  success: 'Saved to Spotify',
  error: 'Try again',
};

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
  if (raceSeconds <= 0) {
    return (
      <p className="card-note">
        Set a target time on the Pace tab to see how far your music stretches.
      </p>
    );
  }

  const shortfall = raceSeconds - playlistSeconds;
  const covers = shortfall <= COVERAGE_TOLERANCE_SECONDS;
  const fillPercent = Math.min(100, (playlistSeconds / raceSeconds) * 100);

  let sentence: ReactNode;
  if (shortfall > COVERAGE_TOLERANCE_SECONDS) {
    // Rounded before formatting: formatTotalTime renders a fractional 59.7s as
    // ":60".
    sentence = (
      <>
        Covers{' '}
        <span className="num">
          {formatTotalTime(Math.round(playlistSeconds))}
        </span>{' '}
        of your{' '}
        <span className="num">{formatTotalTime(Math.round(raceSeconds))}</span>{' '}
        race — about {formatDurationWords(shortfall)} of silence at the end
      </>
    );
  } else if (-shortfall > COVERAGE_TOLERANCE_SECONDS) {
    sentence = (
      <>Covers your whole race with {formatDurationWords(-shortfall)} to spare</>
    );
  } else {
    sentence = <>Covers your whole race, ending within seconds of the finish</>;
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
  return (
    <p className="card-note music-attribution">
      <Icon name="spotify" size={14} className="music-attribution-icon" />
      Playlists, tracks and cover art provided by Spotify.
    </p>
  );
}

/**
 * The Music tab. Three states in sequence: connect the account, pick a
 * playlist, then work on the running order the race will actually hear.
 */
export default function MusicScreen() {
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
            <h2 className="card-title">Run to your own playlist</h2>
          </div>
          <p className="card-note">
            Connecting your Spotify account lets this tab plan the soundtrack of
            the race, not just the pacing.
          </p>
          <ul className="music-perks">
            <li className="music-perk">
              <Icon name="music" size={16} className="music-perk-icon" />
              Import any playlist from your account
            </li>
            <li className="music-perk">
              <Icon name="flag" size={16} className="music-perk-icon" />
              See which song plays at which kilometre of the route
            </li>
            <li className="music-perk">
              <Icon name="sync" size={16} className="music-perk-icon" />
              Save the reordered playlist back to Spotify
            </li>
          </ul>
          <SpotifyLogin
            isAuthenticated={false}
            onLogin={login}
            onLogout={logout}
            isRestoring={isRestoringAuth}
            block
          />
          {authError && <p className="error-text music-auth-error">{authError}</p>}
        </section>
        <SpotifyAttribution />
      </div>
    );
  }

  const viewSwitch = (
    <Segmented
      options={MUSIC_VIEWS}
      value={view}
      onChange={setView}
      ariaLabel="Music view"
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
            {playlistName ?? 'Your playlist'}
          </h2>
          <span className="card-hint num">
            {songs.length} {songs.length === 1 ? 'song' : 'songs'}
          </span>
        </div>

        <CoverageMeter
          playlistSeconds={playlistSeconds}
          raceSeconds={finishSeconds}
        />

        {!hasRoute && (
          <div className="notice music-notice">
            <Icon name="info" size={16} className="notice-icon" />
            No route loaded yet, so kilometres come from a standard 21.1 km half
            marathon. Load your GPX on the Route tab for the real thing.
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
            {SYNC_LABEL[syncStatus]}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={clearPlaylist}
          >
            Change playlist
          </button>
        </div>
        {syncError && <p className="error-text music-error">{syncError}</p>}
        <p className="card-note music-actions-note">
          Saving replaces this playlist's order on Spotify. The same songs stay
          in it — only the order changes.
        </p>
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
