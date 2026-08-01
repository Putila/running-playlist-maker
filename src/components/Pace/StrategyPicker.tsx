import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { paceForTargetTime } from '../../utils/paceCompare.ts';
import { pacingStrategies } from '../../utils/pacingStrategies.ts';
import PaceSparkline from './PaceSparkline.tsx';

/**
 * How the target time gets spread over the route.
 *
 * A column of tappable cards rather than a <Segmented>, because the choice is
 * only meaningful alongside each strategy's description and its pace profile,
 * and neither fits in a pill. Each card previews the strategy at the runner's
 * *current* target, so the sparklines answer "what would this actually do to my
 * race" instead of showing a generic shape.
 */
export default function StrategyPicker() {
  const { t } = useTranslation();
  const { setup, setStrategyId, planningDistanceKm, elevationsPerKm } = useRace();

  const hasElevation = elevationsPerKm.length > 0;
  const targetPace = paceForTargetTime(
    planningDistanceKm,
    setup.targetTimeSeconds,
  );

  const options = useMemo(
    () =>
      pacingStrategies
        .filter((strategy) => !strategy.requiresElevation || hasElevation)
        .map((strategy) => ({
          strategy,
          profile:
            targetPace > 0
              ? strategy
                  .generate(planningDistanceKm, targetPace, elevationsPerKm)
                  .map((entry) => entry.paceMinPerKm)
              : [],
        })),
    [hasElevation, targetPace, planningDistanceKm, elevationsPerKm],
  );

  return (
    <section className="card">
      <div className="card-header">
        <h2 className="card-title">{t('pace.strategy.title')}</h2>
        <span className="card-hint">{t('pace.strategy.hint')}</span>
      </div>

      <ul className="pace-strategy-list">
        {options.map(({ strategy, profile }) => {
          const active = strategy.id === setup.strategyId;
          return (
            <li key={strategy.id}>
              <button
                type="button"
                className={`pace-strategy ${active ? 'pace-strategy-active' : ''}`}
                aria-pressed={active}
                onClick={() => setStrategyId(strategy.id)}
              >
                <span className="pace-strategy-spark">
                  <PaceSparkline paces={profile} />
                </span>
                <span className="pace-strategy-text">
                  <span className="pace-strategy-name">
                    {t(strategy.nameKey)}
                  </span>
                  <span className="pace-strategy-desc">
                    {t(strategy.descriptionKey)}
                  </span>
                </span>
                <span className="pace-strategy-mark">
                  {active && <Icon name="check" size={18} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {!hasElevation && (
        <p className="card-note pace-strategy-note">
          {t('pace.strategy.elevationNote')}
        </p>
      )}
    </section>
  );
}
