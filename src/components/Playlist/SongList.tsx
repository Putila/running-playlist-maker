import { useCallback, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import { formatDecimal } from '../../utils/locale.ts';
import { formatTotalTime } from '../../utils/pace.ts';
import { formatMinutesSeconds } from '../../utils/raceDates.ts';
import TempoBadge from './TempoBadge.tsx';
import type { SongTempo } from './songTempo.ts';
import type { Song, SongPlacement } from '../../types/index.ts';

interface SongListProps {
  songs: Song[];
  /**
   * Placements in playlist order. Shorter than `songs` when the music outlasts
   * the race, so entries are matched by index — a playlist may hold the same
   * track twice, and keying by track id would merge those two rows.
   */
  placements: SongPlacement[];
  finishSeconds: number;
  /** Tempo verdicts by index, matched to `songs` the same way placements are. */
  tempos?: SongTempo[];
  onMove: (from: number, to: number) => void;
  onDelete: (songId: string) => void;
}

/**
 * Elapsed race clock: 'M:SS' inside the first hour, 'H:MM:SS' after it. Rounded
 * before formatting, because formatTotalTime renders a fractional 59.7s as ":60".
 */
function formatElapsed(seconds: number): string {
  return seconds >= 3600
    ? formatTotalTime(Math.round(seconds))
    : formatMinutesSeconds(seconds);
}

/**
 * The running order, one row per song with the kilometre and the elapsed clock
 * where it starts. Reordering is done with the up/down buttons: dragging a row
 * with a finger scrolls the page instead of moving anything, so on a phone the
 * buttons are the only reordering that actually works. Mouse dragging is kept
 * on top of them as a convenience.
 */
export default function SongList({
  songs,
  placements,
  finishSeconds,
  tempos,
  onMove,
  onDelete,
}: SongListProps) {
  const { t } = useTranslation();
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const handleDragOver = useCallback(
    (event: DragEvent<HTMLLIElement>, index: number) => {
      if (dragFrom === null) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      setDragOver(index);
    },
    [dragFrom],
  );

  const handleDrop = useCallback(
    (event: DragEvent<HTMLLIElement>, index: number) => {
      event.preventDefault();
      if (dragFrom !== null && dragFrom !== index) onMove(dragFrom, index);
      setDragFrom(null);
      setDragOver(null);
    },
    [dragFrom, onMove],
  );

  const handleDragEnd = useCallback(() => {
    setDragFrom(null);
    setDragOver(null);
  }, []);

  if (songs.length === 0) {
    return (
      <section className="card">
        <div className="empty-state">
          <Icon name="music" size={32} className="empty-state-icon" />
          <p className="empty-state-title">{t('music.songList.emptyTitle')}</p>
          <p className="empty-state-text">{t('music.songList.emptyText')}</p>
        </div>
      </section>
    );
  }

  const lastIndex = songs.length - 1;

  return (
    <section className="card card-flush">
      <div className="card-header song-list-header">
        <h2 className="card-title">{t('music.songList.title')}</h2>
        <span className="card-hint">{t('music.songList.hint')}</span>
      </div>

      <ol className="song-list">
        {songs.map((song, index) => {
          const placement: SongPlacement | undefined = placements[index];
          // Anything starting at or after the finish never reaches the runner's
          // ears, and neither does anything the placement pass ran out of race
          // for.
          const played =
            placement !== undefined && placement.startTime < finishSeconds
              ? placement
              : undefined;

          const rowClass = [
            'song-row',
            played ? '' : 'song-row-after',
            dragFrom === index ? 'song-row-dragging' : '',
            dragOver === index && dragFrom !== index ? 'song-row-drop' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <li
              key={`${song.id}-${index}`}
              className={rowClass}
              draggable
              onDragStart={() => setDragFrom(index)}
              onDragOver={(event) => handleDragOver(event, index)}
              onDrop={(event) => handleDrop(event, index)}
              onDragEnd={handleDragEnd}
            >
              <span className="song-index num">{index + 1}</span>

              {song.albumArt ? (
                <img
                  className="song-art"
                  src={song.albumArt}
                  alt=""
                  width={44}
                  height={44}
                  loading="lazy"
                />
              ) : (
                <span className="song-art song-art-empty">
                  <Icon name="music" size={18} />
                </span>
              )}

              <div className="song-main">
                <span className="song-name truncate">{song.name}</span>
                <span className="song-artist truncate">{song.artist}</span>
              </div>

              <div className="song-foot">
                <div className="song-badges">
                  {played ? (
                    <>
                      <span className="song-badge song-badge-km num">
                        {t('music.songList.kmBadge', {
                          value: formatDecimal(played.startDistance / 1000, 1),
                        })}
                      </span>
                      <span className="song-badge num">
                        {formatElapsed(played.startTime)}
                      </span>
                    </>
                  ) : (
                    <span className="song-badge song-badge-after">
                      <Icon name="flag" size={12} />
                      {t('music.songList.afterFinish')}
                    </span>
                  )}
                  <TempoBadge tempo={tempos?.[index]} />
                  <span className="song-length num">
                    {formatMinutesSeconds(song.durationMs / 1000)}
                  </span>
                </div>

                <div className="song-ctls">
                  <button
                    type="button"
                    className="btn-icon song-ctl"
                    onClick={() => onMove(index, index - 1)}
                    disabled={index === 0}
                    aria-label={t('music.songList.moveEarlier', {
                      name: song.name,
                    })}
                  >
                    <Icon
                      name="chevronDown"
                      size={20}
                      className="song-icon-up"
                    />
                  </button>
                  <button
                    type="button"
                    className="btn-icon song-ctl"
                    onClick={() => onMove(index, index + 1)}
                    disabled={index === lastIndex}
                    aria-label={t('music.songList.moveLater', {
                      name: song.name,
                    })}
                  >
                    <Icon name="chevronDown" size={20} />
                  </button>
                  <button
                    type="button"
                    className="btn-icon song-ctl song-ctl-delete"
                    onClick={() => onDelete(song.id)}
                    aria-label={t('music.songList.remove', { name: song.name })}
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
