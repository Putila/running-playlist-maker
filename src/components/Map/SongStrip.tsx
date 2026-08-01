import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SongPlacement } from '../../types/index.ts';
import { colorForIndex, darkenColor } from '../../utils/songColors.ts';
import { formatDecimal } from '../../utils/locale.ts';
import { formatElapsed } from '../../utils/raceDates.ts';
import './SongStrip.css';

interface SongStripProps {
  placements: SongPlacement[];
  /** Route length in metres. */
  totalDistance: number;
  /** Called when a block is picked, e.g. to scroll the running order to it. */
  onSelect?: (placement: SongPlacement, index: number) => void;
}

/**
 * Label every 5 km; a label per km is unreadable on a phone.
 *
 * The final kilometre is labelled too, but only when it is far enough from the
 * last multiple of five to not collide with it — on a 21.4 km half that would
 * otherwise print "20 21" on top of itself. The exact distance is in the header
 * anyway, so dropping it costs nothing.
 */
function isLabelledKm(km: number, lastKm: number): boolean {
  if (km === 0) return true;
  if (km === lastKm) return lastKm % 5 >= 2;
  return km % 5 === 0;
}

/**
 * The playlist laid along the route, distance-proportional, directly under the
 * map — so the coloured stretches up there stop being unexplained.
 *
 * This is also the legend. A 40-row colour key would not fit on a phone, so
 * identifying a colour is a tap instead: the strip is the key, and the line
 * underneath names whatever you touched. Blocks are 44px tall for that reason.
 */
export default function SongStrip({
  placements,
  totalDistance,
  onSelect,
}: SongStripProps) {
  const { t } = useTranslation();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const kmTicks = useMemo(() => {
    if (totalDistance <= 0) return [];
    const lastKm = Math.floor(totalDistance / 1000);
    const ticks: { km: number; percent: number; labelled: boolean }[] = [];
    for (let km = 0; km <= lastKm; km++) {
      ticks.push({
        km,
        percent: ((km * 1000) / totalDistance) * 100,
        labelled: isLabelledKm(km, lastKm),
      });
    }
    return ticks;
  }, [totalDistance]);

  if (placements.length === 0 || totalDistance <= 0) return null;

  const active = activeIndex === null ? null : placements[activeIndex] ?? null;

  // The playlist running out before the finish is the single most useful thing
  // this view can show, so the uncovered tail is drawn rather than left blank.
  const lastEnd = placements[placements.length - 1].endDistance;
  const uncoveredMeters = Math.max(0, totalDistance - lastEnd);
  const uncoveredPercent = (uncoveredMeters / totalDistance) * 100;

  const pick = (index: number) => {
    setActiveIndex((previous) => (previous === index ? null : index));
    onSelect?.(placements[index], index);
  };

  return (
    <section className="card song-strip-card">
      <div className="card-header">
        <h2 className="card-title">{t('route.songStrip.title')}</h2>
        <span className="card-hint num">
          {t('common.songCount', { count: placements.length })}
        </span>
      </div>

      <div
        className="song-strip"
        role="group"
        aria-label={t('route.songStrip.stripAria')}
      >
        {placements.map((placement, i) => {
          const left = (placement.startDistance / totalDistance) * 100;
          const width =
            ((placement.endDistance - placement.startDistance) / totalDistance) * 100;
          const color = colorForIndex(i);
          const isActive = activeIndex === i;

          return (
            <button
              type="button"
              key={`${placement.song.id}-${i}`}
              className={`song-strip-block ${isActive ? 'song-strip-block-active' : ''}`}
              style={{
                left: `${left}%`,
                // Sub-percent blocks would be invisible and untappable; a floor
                // means a very short song is at least a findable sliver.
                width: `${Math.max(width, 0.6)}%`,
                backgroundColor: color,
                borderColor: isActive ? darkenColor(color, 60) : 'transparent',
              }}
              aria-pressed={isActive}
              aria-label={t('route.songStrip.blockAria', {
                index: i + 1,
                song: placement.song.name,
                artist: placement.song.artist,
                from: formatDecimal(placement.startDistance / 1000, 1),
                to: formatDecimal(placement.endDistance / 1000, 1),
              })}
              onClick={() => pick(i)}
            >
              {width > 7 && (
                <span className="song-strip-label truncate">{placement.song.name}</span>
              )}
            </button>
          );
        })}

        {uncoveredPercent > 0.5 && (
          <div
            className="song-strip-uncovered"
            style={{ width: `${uncoveredPercent}%` }}
            aria-hidden="true"
          />
        )}
      </div>

      <div className="song-strip-axis" aria-hidden="true">
        {kmTicks.map(({ km, percent, labelled }) => (
          <span
            key={km}
            className={`song-strip-tick ${labelled ? 'song-strip-tick-labelled' : ''}`}
            style={{ left: `${percent}%` }}
          >
            {labelled && <span className="song-strip-tick-label num">{km}</span>}
          </span>
        ))}
      </div>

      {active ? (
        <div className="song-strip-detail">
          {active.song.albumArt && (
            <img className="song-strip-art" src={active.song.albumArt} alt="" />
          )}
          <span className="song-strip-detail-text">
            <span className="song-strip-detail-name truncate">{active.song.name}</span>
            <span className="song-strip-detail-meta truncate">{active.song.artist}</span>
          </span>
          <span className="song-strip-detail-when num">
            <span>
              {formatDecimal(active.startDistance / 1000, 1)}–
              {formatDecimal(active.endDistance / 1000, 1)} {t('common.km')}
            </span>
            <span className="song-strip-detail-time">
              {formatElapsed(active.startTime)}
            </span>
          </span>
        </div>
      ) : (
        <p className="card-note">
          {t('route.songStrip.legend')}
          {uncoveredPercent > 0.5 && (
            <>
              {' '}
              {t('route.songStrip.uncoveredTail', {
                km: formatDecimal(uncoveredMeters / 1000, 1),
              })}
            </>
          )}
        </p>
      )}
    </section>
  );
}
