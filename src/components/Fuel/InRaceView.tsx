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
  const { fuelingPlan, fuelSchedule, stations, hasRoute } = useRace();
  const { inRace } = fuelingPlan;

  return (
    <div className="fuel-view">
      <div className="fuel-stat-stack">
        <div className="stat-grid">
          <Stat label="Carbs" value={`${inRace.carbsPerHour} g/h`} tone="carb" />
          <Stat label="Fluid" value={`${inRace.fluidMlPerHour} ml/h`} tone="water" />
          <Stat label="Sodium" value={`${inRace.sodiumMgPerHour} mg/h`} />
          <Stat
            label="Gels"
            value={`${inRace.servingCount}`}
            sub={`× ${inRace.carbGramsPerServing} g`}
            tone="carb"
          />
        </div>
        <div className="stat-grid">
          <Stat
            label="Total carbs"
            value={`${inRace.totalCarbGrams} g`}
            tone="carb"
          />
          <Stat
            label="Total fluid"
            value={`${inRace.totalFluidMl} ml`}
            tone="water"
          />
        </div>
      </div>

      {inRace.needsMultipleTransportableCarbs && (
        <div className="notice notice-warn">
          <Icon name="alert" size={18} className="notice-icon" />
          <span>
            Above 60 g/h one sugar cannot be absorbed fast enough. Use products
            that blend glucose and fructose at roughly 2:1, and only run this rate
            if you have trained your gut for it in long runs.
          </span>
        </div>
      )}

      {fuelSchedule.length > 0 && stations.length === 0 && (
        <div className="notice">
          <Icon name="info" size={18} className="notice-icon" />
          <span>
            {hasRoute
              ? 'This route has no drinks stations tagged as waypoints, so the gels below are spaced by time alone. Add the stations to the GPX and they will line up with real cups of water.'
              : 'No route is loaded, so the gels below are spaced by time across a half marathon. Load your race GPX on the Route tab to line them up with the real drinks stations.'}
          </span>
        </div>
      )}

      <InRaceSchedule />
    </div>
  );
}
