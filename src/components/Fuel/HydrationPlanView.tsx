import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import Stat from '../ui/Stat.tsx';
import NoteList from './NoteList.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { formatDecimal } from '../../utils/locale.ts';
import { HYPONATRAEMIA_WARNING_ID } from '../../utils/fueling.ts';
import { clockBeforeStart, resolveFuelMessage } from './fuelFormat.ts';

/**
 * Everything to drink, from the day before to the finish line.
 *
 * The warnings sit in the open at the bottom rather than behind a toggle: the
 * failure modes here run in both directions, and the one that lands people in a
 * medical tent is drinking too much, not too little. The one that names that risk
 * is matched by id rather than by wording, so it keeps the louder treatment in
 * every language.
 */
export default function HydrationPlanView() {
  const { t } = useTranslation();
  const { fuelingPlan, setup, fuelSchedule } = useRace();
  const { hydration } = fuelingPlan;

  // What the drinks stations can actually deliver, against what the plan asks
  // for. A cup on the move holds far less than an hourly target implies.
  const scheduledFluidMl = fuelSchedule.reduce((sum, item) => sum + item.fluidMl, 0);
  const fluidShortfallMl = Math.max(
    0,
    fuelingPlan.inRace.totalFluidMl - scheduledFluidMl,
  );
  const stationCount = fuelSchedule.filter((item) => item.fluidMl > 0).length;

  return (
    <div className="fuel-view">
      <section className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">{t('fuel.sweatRate')}</h3>
          <span className="card-hint">
            {hydration.sweatRateIsMeasured
              ? t('fuel.measured')
              : t('fuel.estimated')}
          </span>
        </div>
        <p className="fuel-big">
          <span className="fuel-big-value fuel-big-water num">
            {t('fuel.sweatRateValue', { rate: hydration.estimatedSweatRateLPerH })}
          </span>
          <span className="fuel-big-sub num">
            {t('fuel.hydration.sweatLossSub', {
              litres: hydration.estimatedSweatLossL,
            })}
          </span>
        </p>
        {!hydration.sweatRateIsMeasured && (
          <p className="card-note">{t('fuel.hydration.unmeasuredNote')}</p>
        )}
      </section>

      <section className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">{t('fuel.hydration.dayBeforeTitle')}</h3>
        </div>
        <p className="fuel-big">
          <span className="fuel-big-value fuel-big-water num">
            {t('fuel.stats.millilitres', { ml: hydration.dayBeforeFluidMl })}
          </span>
          <span className="fuel-big-sub">{t('fuel.hydration.dayBeforeSub')}</span>
        </p>
      </section>

      <section className="card card-flush">
        <div className="fuel-flush-header">
          <h3 className="card-title">{t('fuel.hydration.raceMorningTitle')}</h3>
        </div>
        <ol className="fuel-timeline">
          {hydration.preRace.map((step) => {
            const clock = clockBeforeStart(setup.raceStartTime, step.hoursBefore);
            return (
              <li className="fuel-node fuel-node-drink" key={step.hoursBefore}>
                <span className="fuel-node-marker" aria-hidden="true">
                  <Icon name="cup" size={14} />
                </span>
                <div className="fuel-node-body">
                  <div className="fuel-node-head">
                    <span className="fuel-node-label">
                      {resolveFuelMessage(t, step.labelMessage)}
                    </span>
                    {clock && <span className="fuel-node-clock num">{clock}</span>}
                  </div>
                  <div className="fuel-node-meta num">
                    <span className="fuel-figure fuel-figure-water">
                      {t('fuel.stats.millilitres', { ml: step.fluidMl })}
                    </span>
                    {step.sodiumMg > 0 && (
                      <span className="fuel-figure">
                        {t('fuel.schedule.sodiumFigure', { mg: step.sodiumMg })}
                      </span>
                    )}
                  </div>
                  <NoteList notes={step.notes} dense />
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="card fuel-stack">
        <div className="card-header">
          <h3 className="card-title">{t('fuel.hydration.duringRaceTitle')}</h3>
        </div>
        <div className="stat-grid">
          <Stat
            label={t('fuel.stats.fluid')}
            value={t('fuel.stats.perHourFluid', {
              ml: hydration.inRaceFluidMlPerHour,
            })}
            sub={t('fuel.stats.fluidCeiling', { ml: hydration.maxFluidMlPerHour })}
            tone="water"
          />
          <Stat
            label={t('fuel.stats.sodium')}
            value={t('fuel.stats.perHourSodium', {
              mg: hydration.inRaceSodiumMgPerHour,
            })}
            tone="water"
          />
          <Stat
            label={t('fuel.stats.massLoss')}
            value={t('fuel.stats.percent', {
              pct: formatDecimal(hydration.projectedBodyMassLossPct, 1),
            })}
            sub={t('fuel.stats.massLossSub')}
          />
        </div>

        {fluidShortfallMl > 100 && stationCount > 0 && (
          <p className="card-note">
            {t('fuel.hydration.shortfall', {
              count: stationCount,
              scheduled: scheduledFluidMl,
              shortfall: fluidShortfallMl,
            })}
          </p>
        )}
      </section>

      {hydration.warnings.length > 0 && (
        <div className="fuel-warnings">
          {hydration.warnings.map((warning) => (
            <div
              key={warning.id}
              className={`notice ${
                warning.id === HYPONATRAEMIA_WARNING_ID
                  ? 'notice-danger'
                  : 'notice-warn'
              }`}
            >
              <Icon name="alert" size={18} className="notice-icon" />
              <span>{resolveFuelMessage(t, warning)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
