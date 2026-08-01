import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import Stat from '../ui/Stat.tsx';
import CountdownCard from '../Plan/CountdownCard.tsx';
import RaceTimeline from '../Plan/RaceTimeline.tsx';
import RaceDayChecklist from '../Plan/RaceDayChecklist.tsx';
import TrainingPlanView, { type TrainingDefaults } from '../Coach/TrainingPlanView.tsx';

import { useRace } from '../../state/RaceStore.tsx';
import { formatPace, formatTotalTime } from '../../utils/pace.ts';
import { formatDecimal, formatInteger } from '../../utils/locale.ts';
import { addDays, clockAfter, daysUntil, isValidIsoDate, toIsoDateString } from '../../utils/raceDates.ts';
import type { GoalEventType } from '../../types/index.ts';

import './PlanScreen.css';

type PlanView = 'race' | 'training';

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
  const { t } = useTranslation();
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

  const viewOptions = useMemo<SegmentedOption<PlanView>[]>(
    () => [
      { value: 'race', label: t('plan.raceDay'), icon: 'flag' },
      { value: 'training', label: t('plan.view.training'), icon: 'calendar' },
    ],
    [t],
  );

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
        options={viewOptions}
        value={view}
        onChange={setView}
        ariaLabel={t('plan.view.ariaLabel')}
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
              <span>{t('plan.keyNumbers.title')}</span>
              <span className="num">
                {t('plan.keyNumbers.startAt', { time: setup.raceStartTime })}
              </span>
            </p>
            <div className="stat-grid">
              <Stat
                label={t('plan.keyNumbers.distance')}
                value={`${formatDecimal(planningDistanceKm, 2)} km`}
                sub={
                  hasRoute
                    ? t('plan.keyNumbers.fromRoute')
                    : t('plan.keyNumbers.halfMarathon')
                }
              />
              <Stat
                label={t('plan.keyNumbers.finish')}
                value={formatTotalTime(finishSeconds)}
                sub={
                  finishClock
                    ? t('plan.keyNumbers.finishClock', { clock: finishClock })
                    : undefined
                }
                tone="accent"
              />
              <Stat
                label={t('plan.keyNumbers.avgPace')}
                value={`${formatPace(avgPaceMinPerKm)}/km`}
              />
              <Stat
                label={t('plan.keyNumbers.carbs')}
                value={`${formatInteger(inRace.totalCarbGrams)} g`}
                sub={t('plan.keyNumbers.carbsPerHour', {
                  grams: formatInteger(inRace.carbsPerHour),
                })}
                tone="carb"
              />
              <Stat
                label={t('plan.keyNumbers.fluid')}
                value={`${formatInteger(inRace.totalFluidMl)} ml`}
                sub={t('plan.keyNumbers.fluidPerHour', {
                  ml: formatInteger(inRace.fluidMlPerHour),
                })}
                tone="water"
              />
              <Stat
                label={t('plan.keyNumbers.gels')}
                value={formatInteger(inRace.servingCount)}
                sub={t('plan.keyNumbers.gramsEach', {
                  grams: formatInteger(inRace.carbGramsPerServing),
                })}
              />
              <Stat
                label={t('plan.keyNumbers.songs')}
                value={formatInteger(songs.length)}
                sub={
                  songs.length > 0
                    ? t('plan.keyNumbers.inPlaylist')
                    : t('plan.keyNumbers.noSongs')
                }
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
