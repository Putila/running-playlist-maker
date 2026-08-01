import { Trans, useTranslation } from 'react-i18next';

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
  const { t } = useTranslation();
  const { status, done, total, pending, withoutIsrc, known } = analysis;
  const [oneToOneLow, oneToOneHigh] = target.bpmRange;
  const [halfLow, halfHigh] = target.halfTimeBpmRange;

  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  return (
    <section className="card tempo-card">
      <div className="card-header">
        <h2 className="card-title">{t('music.tempo.title')}</h2>
        <span className="card-hint num">
          {t('music.tempo.spmTarget', {
            spm: target.stepsPerMinute,
            unit: t('common.spm'),
          })}
        </span>
      </div>

      <p className="card-note">
        <Trans
          i18nKey="music.tempo.windowNote"
          values={{
            oneToOne: `${oneToOneLow}–${oneToOneHigh}`,
            halfTime: `${halfLow}–${halfHigh}`,
          }}
          components={{ num: <span className="num" /> }}
        />
      </p>

      {status === 'running' ? (
        <>
          <div className="tempo-progress" aria-hidden="true">
            <div className="tempo-progress-fill" style={{ width: `${percent}%` }} />
          </div>
          <p className="card-note num" role="status">
            {t('music.tempo.checking', { done, total })}
          </p>
          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={analysis.cancel}
          >
            {t('common.stop')}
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
                {t('music.tempo.summaryLabel')}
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
              {known > 0
                ? t('music.tempo.checkMore', { pending })
                : t('music.tempo.findTempos', { count: pending })}
            </button>
          )}

          {pending > 0 && (
            <p className="card-note">
              {t('music.tempo.downloadNote', { size: megabytes(pending) })}
            </p>
          )}

          {pending === 0 && ratedCount === 0 && withoutIsrc === 0 && (
            <p className="card-note">{t('music.tempo.nothingToCheck')}</p>
          )}

          {known > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-block btn-sm"
              onClick={analysis.forget}
            >
              {t('music.tempo.forget')}
            </button>
          )}
        </>
      )}

      {withoutIsrc > 0 && (
        <div className="notice">
          <Icon name="info" size={16} className="notice-icon" />
          <span>{t('music.tempo.noIsrc', { count: withoutIsrc })}</span>
        </div>
      )}

      <p className="card-note tempo-attribution">
        {t('music.tempo.attribution')}
      </p>
    </section>
  );
}
