import { Trans, useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import type { SongTempo } from './songTempo.ts';

/**
 * One song's tempo verdict.
 *
 * A track that has not been checked yet renders nothing at all. An empty state
 * on every row of a 40-song list is noise, and more importantly "unknown" must
 * never be allowed to read as "mismatch" — so the only time an absent tempo is
 * mentioned is when a lookup genuinely ran and found nothing.
 */
export default function TempoBadge({ tempo }: { tempo: SongTempo | undefined }) {
  const { t } = useTranslation();

  if (!tempo) return null;

  if (tempo.bpm === null) {
    return tempo.looked ? (
      <span className="song-badge song-badge-tempo-unknown">
        {t('music.tempo.badge.noTempo')}
      </span>
    ) : null;
  }

  const match = tempo.match;

  if (!match || match.inSync) {
    return (
      <span
        className="song-badge song-badge-tempo song-badge-tempo-ok"
        title={
          match?.ratio === '2:1'
            ? t('music.tempo.badge.oneEveryTwoSteps')
            : t('music.tempo.badge.onePerStep')
        }
      >
        <Icon name="check" size={11} />
        <span className="num">{tempo.bpm}</span> {t('common.bpm')}
      </span>
    );
  }

  const off = Math.abs(Math.round(match.deltaBpm));
  const below = match.deltaBpm < 0;

  return (
    <span
      className="song-badge song-badge-tempo song-badge-tempo-off"
      title={t(
        below
          ? 'music.tempo.badge.titleBelow'
          : 'music.tempo.badge.titleAbove',
        { off, km: tempo.kmIndex },
      )}
    >
      <Trans
        i18nKey={
          below ? 'music.tempo.badge.offSlow' : 'music.tempo.badge.offFast'
        }
        values={{ bpm: tempo.bpm, off }}
        components={{ num: <span className="num" /> }}
      />
    </span>
  );
}
