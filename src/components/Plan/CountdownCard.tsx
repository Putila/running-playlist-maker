import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import Icon from '../ui/Icon.tsx';
import { formatTotalTime } from '../../utils/pace.ts';
import { formatInteger } from '../../utils/locale.ts';
import { clockAfter, daysUntil, formatLongDate } from '../../utils/raceDates.ts';

interface CountdownCardProps {
  raceName: string;
  raceDateIso: string;
  raceStartTime: string;
  finishSeconds: number;
}

interface Countdown {
  /** The large figure or word, e.g. '22' or 'Tomorrow'. */
  big: string;
  word: string;
  /** Word forms are set smaller and skip tabular digits. */
  isNumber: boolean;
}

/**
 * The whole point of the plan tab is answering "how long have I got?", so the
 * countdown carries every shape of that answer rather than only "N days".
 */
function countdownFor(raceDateIso: string, t: TFunction): Countdown {
  const days = daysUntil(raceDateIso);
  if (days === null) {
    return { big: '--', word: t('plan.countdown.noDate'), isNumber: false };
  }
  if (days < 0) {
    return {
      big: t('plan.countdown.pastBig'),
      word: t('plan.countdown.past'),
      isNumber: false,
    };
  }
  if (days === 0) {
    return {
      big: t('plan.countdown.todayBig'),
      word: t('plan.countdown.today'),
      isNumber: false,
    };
  }
  if (days === 1) {
    return {
      big: t('plan.countdown.tomorrowBig'),
      word: t('plan.countdown.tomorrow'),
      isNumber: false,
    };
  }
  return {
    big: formatInteger(days),
    word: t('plan.countdown.daysToGo'),
    isNumber: true,
  };
}

/**
 * Race identity and the countdown in one block. It sits at the top of the plan
 * tab because it is the only thing a runner checks every single visit.
 */
export default function CountdownCard({
  raceName,
  raceDateIso,
  raceStartTime,
  finishSeconds,
}: CountdownCardProps) {
  const { t } = useTranslation();
  const countdown = countdownFor(raceDateIso, t);
  const finishClock = clockAfter(raceStartTime, finishSeconds);

  return (
    <section className="card plan-countdown">
      <div>
        <h2 className="plan-countdown-name truncate">{raceName}</h2>
        <p className="plan-countdown-date">{formatLongDate(raceDateIso)}</p>
      </div>

      <p className="plan-countdown-hero">
        <span
          className={
            countdown.isNumber
              ? 'plan-countdown-number num'
              : 'plan-countdown-number plan-countdown-number-word'
          }
        >
          {countdown.big}
        </span>
        <span className="plan-countdown-word">{countdown.word}</span>
      </p>

      <div className="plan-countdown-clocks">
        <span className="plan-clock">
          <span className="plan-clock-label">{t('plan.start')}</span>
          <span className="plan-clock-value num">{raceStartTime || '--:--'}</span>
        </span>
        <Icon name="chevronRight" size={16} className="plan-clock-arrow" />
        <span className="plan-clock plan-clock-end">
          <span className="plan-clock-label">{t('plan.countdown.finishAbout')}</span>
          <span className="plan-clock-value num">{finishClock ?? '--:--'}</span>
          <span className="plan-clock-sub num">{formatTotalTime(finishSeconds)}</span>
        </span>
      </div>
    </section>
  );
}
