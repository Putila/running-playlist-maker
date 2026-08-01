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
  if (!tempo) return null;

  if (tempo.bpm === null) {
    return tempo.looked ? (
      <span className="song-badge song-badge-tempo-unknown">no tempo</span>
    ) : null;
  }

  const match = tempo.match;

  if (!match || match.inSync) {
    return (
      <span
        className="song-badge song-badge-tempo song-badge-tempo-ok"
        title={
          match?.ratio === '2:1'
            ? 'One beat every two steps'
            : 'One beat per step'
        }
      >
        <Icon name="check" size={11} />
        <span className="num">{tempo.bpm}</span> BPM
      </span>
    );
  }

  const off = Math.abs(Math.round(match.deltaBpm));
  const direction = match.deltaBpm < 0 ? 'slow' : 'fast';

  return (
    <span
      className="song-badge song-badge-tempo song-badge-tempo-off"
      title={`${off} BPM ${match.deltaBpm < 0 ? 'below' : 'above'} the nearest window for km ${tempo.kmIndex}`}
    >
      <span className="num">{tempo.bpm}</span> BPM · {off} {direction}
    </span>
  );
}
