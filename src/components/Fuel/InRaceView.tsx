import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import Stat from '../ui/Stat.tsx';
import InRaceSchedule from './InRaceSchedule.tsx';
import { useRace } from '../../state/RaceStore.tsx';

/**
 * Race-day fuelling: the hourly targets first, then the schedule that turns them
 * into a list of things to do at named places. This is the view that gets read
 * on the morning of the race, so nothing on it is hidden behind a tap.
 */
export default function InRaceView() {
  const { t } = useTranslation();
  const { fuelingPlan, fuelSchedule, stations, hasRoute } = useRace();
  const { inRace } = fuelingPlan;

  return (
    <div className="fuel-view">
      <div className="fuel-stat-stack">
        <div className="stat-grid">
          <Stat
            label={t('fuel.stats.carbs')}
            value={t('fuel.stats.perHourCarbs', { grams: inRace.carbsPerHour })}
            tone="carb"
          />
          <Stat
            label={t('fuel.stats.fluid')}
            value={t('fuel.stats.perHourFluid', { ml: inRace.fluidMlPerHour })}
            tone="water"
          />
          <Stat
            label={t('fuel.stats.sodium')}
            value={t('fuel.stats.perHourSodium', { mg: inRace.sodiumMgPerHour })}
          />
          <Stat
            label={t('fuel.stats.gels')}
            value={`${inRace.servingCount}`}
            sub={t('fuel.stats.gelsSub', { grams: inRace.carbGramsPerServing })}
            tone="carb"
          />
        </div>
        <div className="stat-grid">
          <Stat
            label={t('fuel.stats.totalCarbs')}
            value={t('fuel.stats.grams', { grams: inRace.totalCarbGrams })}
            tone="carb"
          />
          <Stat
            label={t('fuel.stats.totalFluid')}
            value={t('fuel.stats.millilitres', { ml: inRace.totalFluidMl })}
            tone="water"
          />
        </div>
      </div>

      {inRace.needsMultipleTransportableCarbs && (
        <div className="notice notice-warn">
          <Icon name="alert" size={18} className="notice-icon" />
          <span>{t('fuel.inRace.multipleCarbsNotice')}</span>
        </div>
      )}

      {fuelSchedule.length > 0 && stations.length === 0 && (
        <div className="notice">
          <Icon name="info" size={18} className="notice-icon" />
          <span>
            {hasRoute
              ? t('fuel.inRace.noStationsWithRoute')
              : t('fuel.inRace.noRoute')}
          </span>
        </div>
      )}

      <InRaceSchedule />
    </div>
  );
}
