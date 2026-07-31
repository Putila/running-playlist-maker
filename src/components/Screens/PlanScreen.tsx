import { useMemo, useState } from 'react';

import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import Stat from '../ui/Stat.tsx';
import CountdownCard from '../Plan/CountdownCard.tsx';
import RaceTimeline from '../Plan/RaceTimeline.tsx';
import RaceDayChecklist from '../Plan/RaceDayChecklist.tsx';
import TrainingPlanView, { type TrainingDefaults } from '../Coach/TrainingPlanView.tsx';

import { useRace } from '../../state/RaceStore.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
import { addDays, clockAfter, daysUntil, isValidIsoDate, toIsoDateString } from '../../utils/raceDates.ts';
import type { GoalEventType } from '../../types/index.ts';

import './PlanScreen.css';

type PlanView = 'race' | 'training';

const VIEW_OPTIONS: SegmentedOption<PlanView>[] = [
  { value: 'race', label: 'Race day', icon: 'flag' },
  { value: 'training', label: 'Training', icon: 'calendar' },
];

/** Fallback training block when the race date is missing or already gone. */
const FALLBACK_BLOCK_DAYS = 12 * 7;

/**
 * Which goal event the route being planned looks like. The windows are wide
 * because a measured GPX of a half marathon is never exactly 21.1 km.
 */
function eventTypeForDistance(distanceKm: number): GoalEventType {
  if (distanceKm >= 40 && distanceKm <= 44) return 'marathon';
  if (distanceKm >= 19 && distanceKm <= 23) return 'half_marathon';
  if (distanceKm >= 9 && distanceKm <= 11) return '10k';
  if (distanceKm >= 4.5 && distanceKm <= 5.5) return '5k';
  return 'half_marathon';
}

/**
 * The Plan tab: race day in one distance-ordered list plus a derived checklist,
 * and the training block that leads up to it. Everything else in the app feeds
 * numbers into this screen, so it is the one place the plan is readable whole.
 */
export default function PlanScreen() {
  const {
    setup,
    finishSeconds,
    avgPaceMinPerKm,
    planningDistanceKm,
    totalDistanceMeters,
    hasRoute,
    fuel,
    fuelingPlan,
    fuelSchedule,
    stationTimings,
    placements,
    songs,
    syncStatus,
  } = useRace();

  const [view, setView] = useState<PlanView>('race');

  const totalMeters = hasRoute ? totalDistanceMeters : planningDistanceKm * 1000;
  const finishClock = clockAfter(setup.raceStartTime, finishSeconds);
  const inRace = fuelingPlan.inRace;

  const trainingDefaults = useMemo<TrainingDefaults>(() => {
    const raceIsAhead =
      isValidIsoDate(setup.raceDateIso) && (daysUntil(setup.raceDateIso) ?? -1) > 0;
    return {
      eventType: eventTypeForDistance(planningDistanceKm),
      goalDateIso: raceIsAhead
        ? setup.raceDateIso
        : toIsoDateString(addDays(new Date(), FALLBACK_BLOCK_DAYS)),
      targetTimeSeconds: setup.targetTimeSeconds,
      raceDateIso: setup.raceDateIso,
    };
  }, [setup.raceDateIso, setup.targetTimeSeconds, planningDistanceKm]);

  return (
    <div className="plan-screen">
      <Segmented
        options={VIEW_OPTIONS}
        value={view}
        onChange={setView}
        ariaLabel="Plan view"
      />

      {view === 'race' ? (
        <>
          <CountdownCard
            raceName={setup.raceName}
            raceDateIso={setup.raceDateIso}
            raceStartTime={setup.raceStartTime}
            finishSeconds={finishSeconds}
          />

          <section className="plan-section">
            <p className="section-label">
              <span>Key numbers</span>
              <span className="num">{setup.raceStartTime} start</span>
            </p>
            <div className="stat-grid">
              <Stat
                label="Distance"
                value={`${planningDistanceKm.toFixed(2)} km`}
                sub={hasRoute ? 'from your route' : 'half marathon'}
              />
              <Stat
                label="Finish"
                value={formatTotalTime(finishSeconds)}
                sub={finishClock ? `at ${finishClock}` : undefined}
                tone="accent"
              />
              <Stat label="Avg pace" value={`${formatPace(avgPaceMinPerKm)}/km`} />
              <Stat
                label="Carbs"
                value={`${inRace.totalCarbGrams} g`}
                sub={`${inRace.carbsPerHour} g/h`}
                tone="carb"
              />
              <Stat
                label="Fluid"
                value={`${inRace.totalFluidMl} ml`}
                sub={`${inRace.fluidMlPerHour} ml/h`}
                tone="water"
              />
              <Stat
                label="Gels"
                value={String(inRace.servingCount)}
                sub={`${inRace.carbGramsPerServing} g each`}
              />
              <Stat
                label="Songs"
                value={String(songs.length)}
                sub={songs.length > 0 ? 'in playlist' : 'none yet'}
              />
            </div>
          </section>

          <RaceTimeline
            fuelSchedule={fuelSchedule}
            stationTimings={stationTimings}
            placements={placements}
            totalMeters={totalMeters}
            finishSeconds={finishSeconds}
            avgPaceMinPerKm={avgPaceMinPerKm}
            raceStartTime={setup.raceStartTime}
            hasRoute={hasRoute}
          />

          <RaceDayChecklist
            fuelingPlan={fuelingPlan}
            fuel={fuel}
            raceStartTime={setup.raceStartTime}
            avgPaceMinPerKm={avgPaceMinPerKm}
            hasRoute={hasRoute}
            playlistSaved={syncStatus === 'success'}
          />
        </>
      ) : (
        <TrainingPlanView defaults={trainingDefaults} />
      )}
    </div>
  );
}
