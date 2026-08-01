import Icon from '../ui/Icon.tsx';
import { APPROX_PREVIEW_BYTES } from '../../services/bpm.ts';
import type { BpmAnalysis } from '../../hooks/useBpmAnalysis.ts';
import type { CadenceTarget } from '../../utils/cadence.ts';

interface TempoCardProps {
  analysis: BpmAnalysis;
  target: CadenceTarget;
  /** How many songs currently sit inside a window for their own kilometre. */
  inSyncCount: number;
  /** Songs with a known tempo, i.e. the denominator for inSyncCount. */
  ratedCount: number;
}

function megabytes(count: number): string {
  return `${Math.max(1, Math.round((count * APPROX_PREVIEW_BYTES) / 1_000_000))} MB`;
}

/**
 * Tempo matching for the whole playlist.
 *
 * The work is behind a button rather than automatic because most tracks have no
 * published tempo and have to be measured from a 30-second preview — the
 * download is real and worth naming before it starts.
 */
export default function TempoCard({
  analysis,
  target,
  inSyncCount,
  ratedCount,
}: TempoCardProps) {
  const { status, done, total, pending, withoutIsrc, known } = analysis;
  const [oneToOneLow, oneToOneHigh] = target.bpmRange;
  const [halfLow, halfHigh] = target.halfTimeBpmRange;

  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  return (
    <section className="card tempo-card">
      <div className="card-header">
        <h2 className="card-title">Tempo match</h2>
        <span className="card-hint num">
          {target.stepsPerMinute} spm target
        </span>
      </div>

      <p className="card-note">
        Your cadence at race pace wants music around{' '}
        <span className="num">
          {oneToOneLow}&ndash;{oneToOneHigh}
        </span>{' '}
        BPM, or{' '}
        <span className="num">
          {halfLow}&ndash;{halfHigh}
        </span>{' '}
        at half time. Each song is checked against the kilometre it actually
        plays at, so a negative split wants faster music late.
      </p>

      {status === 'running' ? (
        <>
          <div className="tempo-progress" aria-hidden="true">
            <div className="tempo-progress-fill" style={{ width: `${percent}%` }} />
          </div>
          <p className="card-note num" role="status">
            Checking {done} of {total}…
          </p>
          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={analysis.cancel}
          >
            Stop
          </button>
        </>
      ) : (
        <>
          {ratedCount > 0 && (
            <div className="tempo-summary">
              <span className="tempo-summary-value num">
                {inSyncCount}/{ratedCount}
              </span>
              <span className="tempo-summary-label">
                songs in sync where they play
              </span>
            </div>
          )}

          {pending > 0 && (
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={analysis.start}
            >
              <Icon name="activity" size={18} />
              {known > 0 ? `Check ${pending} more` : `Find tempos (${pending} songs)`}
            </button>
          )}

          {pending > 0 && (
            <p className="card-note">
              Most tracks have no published tempo, so it is measured from a
              30-second preview — about {megabytes(pending)} of download the
              first time. Results are stored on this device, so each track is
              only ever done once.
            </p>
          )}

          {pending === 0 && ratedCount === 0 && withoutIsrc === 0 && (
            <p className="card-note">No songs to check yet.</p>
          )}

          {known > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-block btn-sm"
              onClick={analysis.forget}
            >
              Forget stored tempos
            </button>
          )}
        </>
      )}

      {withoutIsrc > 0 && (
        <div className="notice">
          <Icon name="info" size={16} className="notice-icon" />
          <span>
            {withoutIsrc === 1
              ? '1 song has no recording code from Spotify, so its tempo cannot be looked up.'
              : `${withoutIsrc} songs have no recording code from Spotify, so their tempos cannot be looked up.`}
          </span>
        </div>
      )}

      <p className="card-note tempo-attribution">
        Tempo data from Deezer, measured from preview audio where none is
        published. Estimates, not ground truth.
      </p>
    </section>
  );
}
