import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import NumberField from '../Fuel/NumberField.tsx';
import { useBpmAnalysis } from '../../hooks/useBpmAnalysis.ts';
import { APPROX_PREVIEW_BYTES } from '../../services/bpm.ts';
import {
  addTracksToPlaylist,
  createPlaylist,
  fetchPlaylistTracks,
  fetchUserPlaylists,
  type CreatedPlaylist,
} from '../../utils/spotify.ts';
import { translateSpotifyError } from '../../utils/spotifyErrors.ts';
import {
  clampBpm,
  describeRange,
  matchedMultiple,
  rangeFromCadence,
  type BpmRange,
} from '../../utils/bpmRange.ts';
import { formatElapsed, formatMinutesSeconds } from '../../utils/raceDates.ts';
import type { CadenceTarget } from '../../utils/cadence.ts';
import type { Song, SpotifyPlaylist } from '../../types/index.ts';

interface PlaylistMixerProps {
  token: string;
  cadenceTarget: CadenceTarget;
  /** Race duration, so the mix can be measured against it. */
  finishSeconds: number;
}

function megabytes(trackCount: number): number {
  return Math.max(1, Math.round((trackCount * APPROX_PREVIEW_BYTES) / 1_000_000));
}

/**
 * Build a new playlist from the tracks in several existing ones that sit inside
 * a tempo window.
 *
 * The candidate pool is deliberately the runner's own playlists rather than
 * Spotify search: every track whose tempo is not already known costs a half-
 * megabyte preview download, so an unbounded pool would mean hundreds of
 * megabytes. Choosing the sources keeps that cost visible and finite, and the
 * screen states it in megabytes before anything is fetched.
 */
export default function PlaylistMixer({
  token,
  cadenceTarget,
  finishSeconds,
}: PlaylistMixerProps) {
  const { t } = useTranslation();
  const [playlists, setPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');

  const [range, setRange] = useState<BpmRange>(() => rangeFromCadence(cadenceTarget));

  const [candidates, setCandidates] = useState<Song[] | null>(null);
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [tracksError, setTracksError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedPlaylist | null>(null);

  const bpm = useBpmAnalysis(candidates ?? []);

  useEffect(() => {
    let cancelled = false;
    setLoadingPlaylists(true);
    setListError(null);

    fetchUserPlaylists(token)
      .then((data) => {
        if (!cancelled) setPlaylists(data);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setListError(translateSpotifyError(t, cause, 'music.errors.loadPlaylists'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPlaylists(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, t]);

  const filtered = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return playlists;
    return playlists.filter((playlist) =>
      playlist.name.toLowerCase().includes(needle),
    );
  }, [playlists, filter]);

  const selectedPlaylists = useMemo(
    () => playlists.filter((playlist) => selected.has(playlist.id)),
    [playlists, selected],
  );

  const selectedTrackTotal = useMemo(
    () => selectedPlaylists.reduce((total, playlist) => total + playlist.trackCount, 0),
    [selectedPlaylists],
  );

  const toggle = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    // The pool changed, so anything downstream of it is stale.
    setCandidates(null);
    setCreated(null);
  };

  const loadTracks = useCallback(async () => {
    setLoadingTracks(true);
    setTracksError(null);
    setCreated(null);

    try {
      const collected: Song[] = [];
      const seen = new Set<string>();

      for (const playlist of selectedPlaylists) {
        const songs = await fetchPlaylistTracks(token, playlist.id);
        for (const song of songs) {
          // The same track in three playlists is one candidate, and adding it
          // three times would put three copies in the new playlist.
          if (seen.has(song.id)) continue;
          seen.add(song.id);
          collected.push(song);
        }
      }

      setCandidates(collected);
    } catch (cause: unknown) {
      setTracksError(translateSpotifyError(t, cause, 'music.errors.readPlaylists'));
    } finally {
      setLoadingTracks(false);
    }
  }, [token, selectedPlaylists, t]);

  const matches = useMemo(() => {
    if (!candidates) return [];
    return candidates
      .map((song) => {
        const result = song.isrc ? bpm.results[song.isrc] : undefined;
        if (!result) return null;
        const multiple = matchedMultiple(result.bpm, range);
        return multiple === null ? null : { song, bpm: result.bpm, multiple };
      })
      .filter((entry): entry is { song: Song; bpm: number; multiple: 1 | 2 | 0.5 } =>
        entry !== null,
      );
  }, [candidates, bpm.results, range]);

  const matchSeconds = useMemo(
    () => matches.reduce((total, entry) => total + entry.song.durationMs, 0) / 1000,
    [matches],
  );

  const defaultName = t('music.mix.defaultName', {
    range: describeRange(range),
  });

  const create = useCallback(async () => {
    setCreating(true);
    setCreateError(null);
    try {
      const playlist = await createPlaylist(token, name.trim() || defaultName, {
        description: t('music.mix.description', {
          count: matches.length,
          range: describeRange(range),
        }),
      });
      await addTracksToPlaylist(
        token,
        playlist.id,
        matches.map((entry) => entry.song.uri),
      );
      setCreated(playlist);
    } catch (cause: unknown) {
      setCreateError(translateSpotifyError(t, cause, 'music.errors.createPlaylist'));
    } finally {
      setCreating(false);
    }
  }, [token, name, defaultName, matches, range, t]);

  const scanPercent = bpm.total === 0 ? 0 : Math.round((bpm.done / bpm.total) * 100);
  const rated = candidates
    ? candidates.filter((song) => song.isrc && bpm.results[song.isrc]).length
    : 0;

  return (
    <>
      <section className="card">
        <div className="card-header">
          <h2 className="card-title">{t('music.mix.title')}</h2>
        </div>
        <p className="card-note">{t('music.mix.note')}</p>
      </section>

      {/* --- 1. sources ------------------------------------------------- */}
      <section className="card card-flush">
        <div className="card-header mix-head">
          <h2 className="card-title">{t('music.mix.drawFrom')}</h2>
          <span className="card-hint num">
            {selected.size === 0
              ? t('music.mix.sourceCount', { count: playlists.length })
              : t('music.mix.selectedCount', {
                  count: selected.size,
                  tracks: t('common.trackCount', {
                    count: selectedTrackTotal,
                  }),
                })}
          </span>
        </div>

        {loadingPlaylists && (
          <p className="spinner-text mix-pad">{t('music.loadingPlaylists')}</p>
        )}
        {listError && <p className="error-text mix-pad">{listError}</p>}

        {playlists.length >= 8 && (
          <div className="mix-pad">
            <input
              className="input"
              type="search"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder={t('music.filterPlaylists')}
              aria-label={t('music.filterPlaylistsAria')}
            />
          </div>
        )}

        {filtered.length > 0 && (
          <ul className="mix-sources">
            {filtered.map((playlist) => {
              const isSelected = selected.has(playlist.id);
              return (
                <li key={playlist.id}>
                  <button
                    type="button"
                    className={`mix-source ${isSelected ? 'mix-source-on' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => toggle(playlist.id)}
                  >
                    <span className={`mix-check ${isSelected ? 'mix-check-on' : ''}`}>
                      {isSelected && <Icon name="check" size={14} />}
                    </span>
                    <span className="pl-info">
                      <span className="pl-name truncate">{playlist.name}</span>
                      <span className="pl-count num">
                        {t('common.trackCount', { count: playlist.trackCount })}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* --- 2. the window --------------------------------------------- */}
      <section className="card mix-range-card">
        <div className="card-header">
          <h2 className="card-title">{t('music.mix.tempoWindow')}</h2>
          <span className="card-hint num">{describeRange(range)}</span>
        </div>

        <div
          className="chip-row"
          role="group"
          aria-label={t('music.mix.presetsAria')}
        >
          <button
            type="button"
            className="chip"
            onClick={() => setRange(rangeFromCadence(cadenceTarget))}
          >
            {t('music.mix.presetCadence', {
              low: cadenceTarget.bpmRange[0],
              high: cadenceTarget.bpmRange[1],
            })}
          </button>
          <button
            type="button"
            className="chip"
            onClick={() =>
              setRange((previous) => ({
                ...previous,
                minBpm: cadenceTarget.bpmRange[0] - 8,
                maxBpm: cadenceTarget.bpmRange[1] + 8,
              }))
            }
          >
            {t('music.mix.presetWider')}
          </button>
        </div>

        <div className="field-row">
          <NumberField
            id="mix-min-bpm"
            label={t('music.mix.slowest')}
            value={range.minBpm}
            min={40}
            max={240}
            onChange={(value) =>
              setRange((previous) => ({ ...previous, minBpm: clampBpm(value) }))
            }
          />
          <NumberField
            id="mix-max-bpm"
            label={t('music.mix.fastest')}
            value={range.maxBpm}
            min={40}
            max={240}
            onChange={(value) =>
              setRange((previous) => ({ ...previous, maxBpm: clampBpm(value) }))
            }
          />
        </div>

        <label className="mix-toggle">
          <input
            type="checkbox"
            checked={range.allowHalfDouble}
            onChange={(event) =>
              setRange((previous) => ({
                ...previous,
                allowHalfDouble: event.target.checked,
              }))
            }
          />
          <span>
            {t('music.mix.halfDouble')}
            <span className="mix-toggle-hint">
              {t('music.mix.halfDoubleHint', {
                bpm: Math.round(cadenceTarget.stepsPerMinute / 2),
              })}
            </span>
          </span>
        </label>
      </section>

      {/* --- 3. scan and build ----------------------------------------- */}
      <section className="card mix-build">
        <div className="card-header">
          <h2 className="card-title">{t('music.mix.build')}</h2>
        </div>

        {selected.size === 0 ? (
          <p className="card-note">{t('music.mix.pickOne')}</p>
        ) : candidates === null ? (
          <>
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => void loadTracks()}
              disabled={loadingTracks}
            >
              <Icon name="list" size={18} />
              {loadingTracks
                ? t('music.mix.reading')
                : t('music.mix.readPlaylists', { count: selected.size })}
            </button>
            {tracksError && <p className="error-text mix-gap">{tracksError}</p>}
          </>
        ) : (
          <>
            <div className="stat-grid mix-stats">
              <div className="mix-stat">
                <span className="mix-stat-value num">{candidates.length}</span>
                <span className="mix-stat-label">
                  {t('music.mix.statUnique')}
                </span>
              </div>
              <div className="mix-stat">
                <span className="mix-stat-value num">{rated}</span>
                <span className="mix-stat-label">
                  {t('music.mix.statKnown')}
                </span>
              </div>
              <div className="mix-stat">
                <span className="mix-stat-value mix-stat-value-match num">
                  {matches.length}
                </span>
                <span className="mix-stat-label">
                  {t('music.mix.statMatch')}
                </span>
              </div>
            </div>

            {bpm.status === 'running' ? (
              <>
                <div className="tempo-progress" aria-hidden="true">
                  <div
                    className="tempo-progress-fill"
                    style={{ width: `${scanPercent}%` }}
                  />
                </div>
                <p className="card-note num" role="status">
                  {t('music.tempo.checkingTempo', {
                    done: bpm.done,
                    total: bpm.total,
                  })}
                </p>
                <button type="button" className="btn btn-ghost btn-block" onClick={bpm.cancel}>
                  {t('common.stop')}
                </button>
              </>
            ) : bpm.pending > 0 ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={bpm.start}
                >
                  <Icon name="activity" size={18} />
                  {t('music.mix.checkTempoOf', { count: bpm.pending })}
                </button>
                <p className="card-note">
                  {t('music.mix.downloadNote', {
                    size: megabytes(bpm.pending),
                  })}
                  {bpm.pending > 300 && ` ${t('music.mix.downloadWarning')}`}
                </p>
              </>
            ) : null}

            {matches.length > 0 && (
              <>
                <p className="card-note">
                  {finishSeconds > 0
                    ? t('music.mix.summaryVsRace', {
                        count: matches.length,
                        music: formatElapsed(matchSeconds),
                        race: formatElapsed(finishSeconds),
                      })
                    : t('music.mix.summary', {
                        count: matches.length,
                        music: formatElapsed(matchSeconds),
                      })}
                </p>

                <ul className="mix-preview">
                  {matches.slice(0, 8).map((entry) => (
                    <li key={entry.song.id} className="mix-preview-row">
                      <span className="mix-preview-name truncate">
                        {entry.song.name}
                        <span className="mix-preview-artist"> — {entry.song.artist}</span>
                      </span>
                      <span className="song-badge song-badge-tempo song-badge-tempo-ok">
                        <span className="num">{entry.bpm}</span>
                        {entry.multiple !== 1 && <span className="num">×{entry.multiple}</span>}
                      </span>
                      <span className="song-length num">
                        {formatMinutesSeconds(entry.song.durationMs / 1000)}
                      </span>
                    </li>
                  ))}
                </ul>
                {matches.length > 8 && (
                  <p className="card-note num">
                    {t('music.mix.andMore', { count: matches.length - 8 })}
                  </p>
                )}

                <div className="field">
                  <label className="field-label" htmlFor="mix-name">
                    {t('music.mix.nameLabel')}
                  </label>
                  <input
                    id="mix-name"
                    className="input"
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={defaultName}
                  />
                </div>

                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => void create()}
                  disabled={creating}
                >
                  <Icon name={creating ? 'sync' : 'plus'} size={18} />
                  {creating
                    ? t('music.mix.creating')
                    : t('music.mix.createButton', { count: matches.length })}
                </button>

                <p className="card-note">{t('music.mix.createdNote')}</p>
              </>
            )}

            {matches.length === 0 && bpm.status !== 'running' && rated > 0 && (
              <p className="card-note">
                {t('music.mix.noMatches', { range: describeRange(range) })}
              </p>
            )}

            {createError && <p className="error-text mix-gap">{createError}</p>}

            {created && (
              <div className="notice mix-created">
                <Icon name="check" size={16} className="notice-icon" />
                <span>
                  {t('music.mix.created', {
                    name: created.name,
                    count: matches.length,
                  })}
                  {created.externalUrl && (
                    <>
                      {' '}
                      <a href={created.externalUrl} target="_blank" rel="noreferrer">
                        {t('music.mix.openInSpotify')}
                      </a>
                    </>
                  )}
                </span>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
