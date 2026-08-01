/**
 * Sports-nutrition engine for race-day planning: carbohydrate loading in the
 * days before the race, pre-race and in-race hydration, and in-race fuelling
 * targets.
 *
 * The numbers encode mainstream ACSM / Jeukendrup-consensus ranges rather than
 * anything invented here. Every constant that carries a piece of that guidance
 * is named, so the origin of a number is visible where it is used.
 *
 * The advice comes out as message identifiers rather than sentences: this module
 * is pure and knows nothing about the active language, so the view resolves each
 * id against the `fuel` translation namespace at render time. That also keeps a
 * reworded warning from breaking the tests.
 */

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * One piece of advice, as a translation key plus the numbers it interpolates.
 * `id` is a full key in the `fuel` namespace, so `t(id, values)` resolves it.
 */
export interface FuelMessage {
  id: string;
  values?: Record<string, string | number>;
}

/** Warnings carrying this id get the loudest treatment the view has. */
export const HYPONATRAEMIA_WARNING_ID = 'fuel.hydration.warnings.hyponatraemia';

export interface AthleteProfile {
  weightKg: number;
  /** Measured (preferred) or estimated sweat rate, litres per hour. */
  sweatRateLPerH?: number;
  /** Sweat sodium concentration, mg per litre. Defaults to 900. */
  sweatSodiumMgPerL?: number;
}

export interface RaceConditions {
  temperatureC: number;
  humidityPct?: number;
}

export interface FoodPortion {
  /** The food's name, e.g. 'Pasta, cooked'. */
  name: FuelMessage;
  /** One stated portion of it, e.g. '200 g cooked (about 3 dl)'. */
  portion: FuelMessage;
  /** How many of that portion this row stands for; 1 unless it repeats. */
  servings: number;
  /** Carbohydrate in all `servings` portions together. */
  carbGrams: number;
}

export type CarbLoadIntensity = 'none' | 'moderate' | 'full';

export interface CarbLoadDay {
  daysBefore: number;
  /** Empty when the race date could not be parsed. */
  dateIso: string;
  carbGrams: number;
  carbGramsPerKg: number;
  notes: FuelMessage[];
  exampleFoods: FoodPortion[];
}

export interface RaceMorningMeal {
  hoursBefore: number;
  carbGrams: number;
  carbGramsPerKg: number;
  notes: FuelMessage[];
  exampleFoods: FoodPortion[];
}

export interface CarbLoadPlan {
  intensity: CarbLoadIntensity;
  days: CarbLoadDay[];
  raceMorning: RaceMorningMeal;
  guidance: FuelMessage[];
  /** Scale gain from glycogen-bound water, as a [low, high] kg range. */
  expectedWeightGainKg: [number, number];
}

export interface HydrationStep {
  /** When this drink happens, e.g. '4 h before the start'. */
  labelMessage: FuelMessage;
  hoursBefore: number;
  fluidMl: number;
  sodiumMg: number;
  notes: FuelMessage[];
}

export interface HydrationPlan {
  dayBeforeFluidMl: number;
  preRace: HydrationStep[];
  estimatedSweatRateLPerH: number;
  sweatRateIsMeasured: boolean;
  estimatedSweatLossL: number;
  inRaceFluidMlPerHour: number;
  inRaceSodiumMgPerHour: number;
  maxFluidMlPerHour: number;
  projectedBodyMassLossPct: number;
  /** Safety warnings first, then general advisories that always apply. */
  warnings: FuelMessage[];
}

export interface InRaceFuelTargets {
  raceDurationSeconds: number;
  carbsPerHour: number;
  totalCarbGrams: number;
  fluidMlPerHour: number;
  totalFluidMl: number;
  sodiumMgPerHour: number;
  totalSodiumMg: number;
  /** Number of discrete carb servings (gels/chews) to carry. */
  servingCount: number;
  carbGramsPerServing: number;
  /** True when >60 g/h is targeted and glucose+fructose blends are required. */
  needsMultipleTransportableCarbs: boolean;
  guidance: FuelMessage[];
}

export interface FuelingPlanInput {
  profile: AthleteProfile;
  conditions: RaceConditions;
  raceDurationSeconds: number;
  avgPaceMinPerKm: number;
  raceDateIso: string;
  /** Carb grams per gel/serving the athlete will actually carry. Default 25. */
  carbGramsPerServing?: number;
}

export interface FuelingPlan {
  carbLoad: CarbLoadPlan;
  hydration: HydrationPlan;
  inRace: InRaceFuelTargets;
  disclaimer: FuelMessage;
}

export interface SweatTestInput {
  weightBeforeKg: number;
  weightAfterKg: number;
  fluidDrunkMl: number;
  urineMl?: number;
  durationMinutes: number;
}

// ---------------------------------------------------------------------------
// Constants: sweat-rate model
// ---------------------------------------------------------------------------

const SECONDS_PER_HOUR = 3600;
const MINUTES_PER_HOUR = 60;
const ML_PER_LITRE = 1000;

/** Running costs about 1.036 kcal per kg of body mass per km covered. */
const RUNNING_KCAL_PER_KG_PER_KM = 1.036;
/** About 78% of metabolic energy leaves the body as heat rather than movement. */
const HEAT_FRACTION_OF_METABOLIC_ENERGY = 0.78;
/** Evaporating 1 L of sweat dissipates about 580 kcal. */
const KCAL_PER_LITRE_SWEAT_EVAPORATED = 580;

const MIN_SWEAT_RATE_L_PER_H = 0.4;
const MAX_SWEAT_RATE_L_PER_H = 2.5;

/** Environmental heat-stress multipliers, interpolated and clamped. */
const ENVIRONMENT_TEMPERATURE_ANCHORS: readonly (readonly [number, number])[] = [
  [5, 0.7],
  [10, 0.8],
  [15, 0.9],
  [20, 1.0],
  [25, 1.12],
  [30, 1.25],
  [35, 1.35],
];
/** Factor used when the temperature is unknown; equals the 20 C anchor. */
const NEUTRAL_ENVIRONMENT_FACTOR = 1.0;

// Humid air evaporates sweat less efficiently, so more sweat is produced for
// the same amount of cooling.
const HUMIDITY_LOW_PCT = 30;
const HUMIDITY_HIGH_PCT = 90;
const HUMIDITY_LOW_FACTOR = 0.95;
const HUMIDITY_HIGH_FACTOR = 1.15;
const DEFAULT_HUMIDITY_PCT = 60;

/** Used when a profile carries no usable body mass, so a plan is still shown. */
const FALLBACK_WEIGHT_KG = 70;

// ---------------------------------------------------------------------------
// Constants: hydration and sodium
// ---------------------------------------------------------------------------

const DEFAULT_SWEAT_SODIUM_MG_PER_L = 900;
const MIN_SWEAT_SODIUM_MG_PER_L = 200;
const MAX_SWEAT_SODIUM_MG_PER_L = 2000;

/** Replacing about 70% of sweat losses in a race is the usual target. */
const FLUID_REPLACEMENT_FRACTION = 0.7;
const MIN_IN_RACE_FLUID_ML_PER_H = 300;
/** GI tolerance plus hyponatraemia safety: never plan above this. */
const MAX_IN_RACE_FLUID_ML_PER_H = 800;

/** Replace about half of sodium losses in a race under roughly 3 h. */
const SODIUM_REPLACEMENT_FRACTION = 0.5;
const MIN_IN_RACE_SODIUM_MG_PER_H = 200;
const MAX_IN_RACE_SODIUM_MG_PER_H = 1200;

/**
 * Short races get lower fluid and sodium ceilings than sweat losses alone would
 * suggest.
 *
 * Over an hour or less the cumulative deficit stays well inside the ~2% of body
 * mass where performance starts to drop, so there is nothing to gain from
 * carrying and swallowing 800 ml — and plenty to lose to a sloshing stomach.
 * Drinking to thirst is the right advice at these durations, and these caps keep
 * the printed numbers consistent with that.
 */
const SHORT_RACE_FLUID_CAPS: readonly {
  maxDurationSeconds: number;
  fluidMlPerHour: number;
  sodiumMgPerHour: number;
}[] = [
  { maxDurationSeconds: 45 * 60, fluidMlPerHour: 300, sodiumMgPerHour: 200 },
  { maxDurationSeconds: 75 * 60, fluidMlPerHour: 500, sodiumMgPerHour: 300 },
];

const DAY_BEFORE_FLUID_ML_PER_KG = 40;
/** 5-7 ml/kg 4 h out; this plan uses the middle of the range. */
const PRE_RACE_4H_ML_PER_KG = 6;
/** 3-5 ml/kg 2 h out, only if urine is still dark. */
const PRE_RACE_2H_ML_PER_KG = 4;
/** 150-250 ml shortly before the start; this plan uses the middle. */
const PRE_RACE_FINAL_TOP_UP_ML = 200;
const PRE_RACE_FINAL_TOP_UP_MINUTES = 20;
/** Sodium added to pre-race drinks to help retain the fluid. */
const PRE_LOAD_SODIUM_MG_PER_ML = 1.5;
const MIN_PRE_LOAD_SODIUM_MG = 400;
const MAX_PRE_LOAD_SODIUM_MG = 1000;

/** Above this projected body-mass loss, performance and safety suffer. */
const BODY_MASS_LOSS_WARNING_PCT = 2;
/** At or above this temperature the plan adds a heat-specific warning. */
const HEAT_WARNING_TEMPERATURE_C = 25;

// ---------------------------------------------------------------------------
// Constants: carbohydrate loading
// ---------------------------------------------------------------------------

/** At or above 90 min, loading starts to pay off. */
const CARB_LOAD_MODERATE_MIN_SECONDS = 90 * 60;
/** Above 3 h, full loading is warranted. */
const CARB_LOAD_FULL_MIN_SECONDS = 3 * SECONDS_PER_HOUR;

interface CarbLoadRange {
  minGPerKg: number;
  maxGPerKg: number;
  dayCount: number;
}

const CARB_LOAD_RANGES: Record<CarbLoadIntensity, CarbLoadRange> = {
  // No loading: a normal high-carb day is enough.
  none: { minGPerKg: 5, maxGPerKg: 7, dayCount: 1 },
  // 7-10 g/kg/day over the final 1-2 days; this plan uses 2 days.
  moderate: { minGPerKg: 7, maxGPerKg: 10, dayCount: 2 },
  // 10-12 g/kg/day over the final 36-48 h.
  full: { minGPerKg: 10, maxGPerKg: 12, dayCount: 2 },
};

const EXPECTED_WEIGHT_GAIN_KG: Record<CarbLoadIntensity, [number, number]> = {
  none: [0, 0.5],
  moderate: [0.5, 1.5],
  full: [1, 2],
};

const PROTEIN_MIN_G_PER_KG = 1.2;
const PROTEIN_MAX_G_PER_KG = 1.6;

const RACE_MORNING_HOURS_BEFORE = 3;
/** 1-4 g/kg is the accepted range 1-4 h out; this plan uses 2 g/kg at 3 h. */
const RACE_MORNING_CARB_G_PER_KG = 2;

const CARB_LOAD_MAX_DISTINCT_FOODS = 12;
const CARB_LOAD_MAX_FOOD_REPEATS = 3;
const RACE_MORNING_MAX_DISTINCT_FOODS = 5;
const RACE_MORNING_MAX_FOOD_REPEATS = 2;

// ---------------------------------------------------------------------------
// Constants: in-race carbohydrate
// ---------------------------------------------------------------------------

/**
 * In-race carbohydrate bands. Each band applies while the race duration is
 * below `maxDurationSeconds`. The 2.5-3 h band sits inside the 60-90 g/h
 * consensus window and is graded so only genuinely long races get 90 g/h.
 */
const IN_RACE_CARB_BANDS: readonly { maxDurationSeconds: number; carbsPerHour: number }[] = [
  { maxDurationSeconds: 45 * 60, carbsPerHour: 0 },
  { maxDurationSeconds: 75 * 60, carbsPerHour: 15 },
  { maxDurationSeconds: 120 * 60, carbsPerHour: 30 },
  { maxDurationSeconds: 150 * 60, carbsPerHour: 60 },
  { maxDurationSeconds: 180 * 60, carbsPerHour: 75 },
  { maxDurationSeconds: Number.POSITIVE_INFINITY, carbsPerHour: 90 },
];

/** A single glucose source saturates absorption near this rate. */
const SINGLE_TRANSPORTABLE_CARB_LIMIT_G_PER_H = 60;
const DEFAULT_CARB_GRAMS_PER_SERVING = 25;

const DISCLAIMER_ID = 'disclaimer';

// ---------------------------------------------------------------------------
// Internal helpers: messages
// ---------------------------------------------------------------------------

/**
 * A piece of advice as a key in the `fuel` namespace. The prefix is added here
 * so every id this module hands out is resolvable with a bare `t(id, values)`,
 * whichever screen is doing the resolving.
 */
function msg(id: string, values?: Record<string, string | number>): FuelMessage {
  return values === undefined ? { id: `fuel.${id}` } : { id: `fuel.${id}`, values };
}

// ---------------------------------------------------------------------------
// Internal helpers: numbers
// ---------------------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function roundToNearest(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

function sanitizeSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return seconds;
}

/**
 * Body mass to plan from. Missing or nonsensical values fall back to 70 kg so
 * an incomplete form still renders a plan instead of NaN.
 */
function resolveWeightKg(weightKg: number): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return FALLBACK_WEIGHT_KG;
  return weightKg;
}

function resolveSweatSodiumMgPerL(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_SWEAT_SODIUM_MG_PER_L;
  }
  return clamp(value, MIN_SWEAT_SODIUM_MG_PER_L, MAX_SWEAT_SODIUM_MG_PER_L);
}

function resolveCarbGramsPerServing(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_CARB_GRAMS_PER_SERVING;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Internal helpers: dates
// ---------------------------------------------------------------------------

/**
 * Parse 'YYYY-MM-DD' as a local date. Date.parse on a bare ISO date is UTC,
 * which shifts the day for anyone east or west of Greenwich.
 */
function parseLocalIsoDate(dateIso: string): Date | null {
  const parts = dateIso.split('-');
  if (parts.length !== 3) return null;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function toLocalIsoDate(date: Date): string {
  const year = `${date.getFullYear()}`.padStart(4, '0');
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

// ---------------------------------------------------------------------------
// Internal helpers: food catalogue
// ---------------------------------------------------------------------------

interface CatalogueFood {
  /** Message id root: `foods.<id>.name` and `foods.<id>.portion`. */
  id: string;
  /** Carbohydrate in one stated portion. */
  carbGrams: number;
  /** Safe in the final 24-36 h, when fibre has to come down. */
  lastDayFriendly: boolean;
  /** Safe as part of a pre-race breakfast: low fibre, low fat, familiar. */
  raceMorningFriendly: boolean;
}

/**
 * High-carbohydrate, low-fibre options that are easy to buy in Finland. Carb
 * grams are for the stated portion. Order is the order they get picked in, so
 * meal staples come before drinks and toppings.
 */
const FOOD_CATALOGUE: readonly CatalogueFood[] = [
  { id: 'pasta', carbGrams: 60, lastDayFriendly: true, raceMorningFriendly: false },
  { id: 'whiteRice', carbGrams: 56, lastDayFriendly: true, raceMorningFriendly: false },
  { id: 'potatoes', carbGrams: 48, lastDayFriendly: true, raceMorningFriendly: false },
  { id: 'ricePudding', carbGrams: 48, lastDayFriendly: true, raceMorningFriendly: true },
  { id: 'bagel', carbGrams: 47, lastDayFriendly: true, raceMorningFriendly: true },
  { id: 'cornflakes', carbGrams: 42, lastDayFriendly: true, raceMorningFriendly: true },
  { id: 'pancakes', carbGrams: 34, lastDayFriendly: true, raceMorningFriendly: false },
  { id: 'whiteBread', carbGrams: 28, lastDayFriendly: true, raceMorningFriendly: true },
  { id: 'banana', carbGrams: 27, lastDayFriendly: true, raceMorningFriendly: true },
  { id: 'orangeJuice', carbGrams: 25, lastDayFriendly: true, raceMorningFriendly: true },
  { id: 'jam', carbGrams: 24, lastDayFriendly: true, raceMorningFriendly: true },
  { id: 'riceCakes', carbGrams: 21, lastDayFriendly: true, raceMorningFriendly: true },
  { id: 'honey', carbGrams: 16, lastDayFriendly: true, raceMorningFriendly: true },
  {
    id: 'raisins',
    carbGrams: 30,
    // Bulk dried fruit brings fibre and sorbitol with it, so keep it to the
    // earlier loading days.
    lastDayFriendly: false,
    raceMorningFriendly: false,
  },
  { id: 'sportsDrink', carbGrams: 30, lastDayFriendly: true, raceMorningFriendly: true },
  { id: 'maltodextrinDrink', carbGrams: 57, lastDayFriendly: true, raceMorningFriendly: true },
];

/**
 * Pick example portions that add up to roughly the target. The selection never
 * overshoots the target; it can undershoot by less than the smallest portion in
 * the pool.
 */
function selectExampleFoods(
  targetCarbGrams: number,
  pool: readonly CatalogueFood[],
  maxDistinctItems: number,
  maxRepeatsPerItem: number,
): FoodPortion[] {
  if (!Number.isFinite(targetCarbGrams) || targetCarbGrams <= 0) return [];

  const selected: FoodPortion[] = [];
  let remaining = targetCarbGrams;

  for (const food of pool) {
    if (selected.length >= maxDistinctItems) break;
    if (food.carbGrams <= 0) continue;
    const servings = Math.min(maxRepeatsPerItem, Math.floor(remaining / food.carbGrams));
    if (servings < 1) continue;
    selected.push({
      name: msg(`foods.${food.id}.name`),
      portion: msg(`foods.${food.id}.portion`),
      servings,
      carbGrams: servings * food.carbGrams,
    });
    remaining -= servings * food.carbGrams;
  }

  return selected;
}

// ---------------------------------------------------------------------------
// Sweat rate
// ---------------------------------------------------------------------------

/** Heat-stress multiplier for air temperature, interpolated between anchors. */
function environmentFactorFor(temperatureC: number): number {
  if (!Number.isFinite(temperatureC)) return NEUTRAL_ENVIRONMENT_FACTOR;

  const anchors = ENVIRONMENT_TEMPERATURE_ANCHORS;
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  if (temperatureC <= first[0]) return first[1];
  if (temperatureC >= last[0]) return last[1];

  for (let i = 1; i < anchors.length; i++) {
    const [prevTemp, prevFactor] = anchors[i - 1];
    const [currTemp, currFactor] = anchors[i];
    if (temperatureC <= currTemp) {
      const fraction = (temperatureC - prevTemp) / (currTemp - prevTemp);
      return prevFactor + fraction * (currFactor - prevFactor);
    }
  }

  return last[1];
}

/** Humidity multiplier, linear from 0.95 at 30% RH to 1.15 at 90% RH. */
function humidityFactorFor(humidityPct: number): number {
  const value = Number.isFinite(humidityPct) ? humidityPct : DEFAULT_HUMIDITY_PCT;
  const relativeHumidity = clamp(value, HUMIDITY_LOW_PCT, HUMIDITY_HIGH_PCT);
  const fraction =
    (relativeHumidity - HUMIDITY_LOW_PCT) / (HUMIDITY_HIGH_PCT - HUMIDITY_LOW_PCT);
  return HUMIDITY_LOW_FACTOR + fraction * (HUMIDITY_HIGH_FACTOR - HUMIDITY_LOW_FACTOR);
}

/**
 * Estimate sweat rate in litres per hour from a metabolic-heat balance: the
 * runner's heat production divided by the heat one litre of evaporated sweat
 * removes, adjusted for how hard the environment makes that evaporation.
 *
 * The result is clamped to 0.4-2.5 L/h and rounded to 2 decimals. A zero or
 * non-finite pace clamps to the upper bound, and a missing body mass falls back
 * to 70 kg.
 */
export function estimateSweatRate(
  profile: AthleteProfile,
  conditions: RaceConditions,
  paceMinPerKm: number,
): number {
  const weightKg = resolveWeightKg(profile.weightKg);
  if (!Number.isFinite(paceMinPerKm) || paceMinPerKm <= 0) {
    return MAX_SWEAT_RATE_L_PER_H;
  }

  // 1. Speed implied by the pace.
  const speedKmh = MINUTES_PER_HOUR / paceMinPerKm;
  // 2. Energy cost of running that speed.
  const metabolicKcalPerH = RUNNING_KCAL_PER_KG_PER_KM * weightKg * speedKmh;
  // 3. The share of that energy that has to be dissipated as heat.
  const heatKcalPerH = HEAT_FRACTION_OF_METABOLIC_ENERGY * metabolicKcalPerH;
  // 4. How much harder the environment makes cooling.
  const environmentFactor = environmentFactorFor(conditions.temperatureC);
  const humidityFactor = humidityFactorFor(conditions.humidityPct ?? DEFAULT_HUMIDITY_PCT);
  // 5. Sweat needed to carry that heat away.
  const sweatRateLPerH =
    (heatKcalPerH / KCAL_PER_LITRE_SWEAT_EVAPORATED) * environmentFactor * humidityFactor;

  // 6. Keep the answer inside a physiologically plausible range.
  return roundTo(clamp(sweatRateLPerH, MIN_SWEAT_RATE_L_PER_H, MAX_SWEAT_RATE_L_PER_H), 2);
}

/**
 * Sweat rate in litres per hour from a real sweat test, treating 1 kg of body
 * mass change as 1 L of fluid. Negative results (net fluid gain) clamp to 0,
 * and a zero-length test returns 0.
 */
export function sweatRateFromTest(input: SweatTestInput): number {
  const durationMinutes = input.durationMinutes;
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) return 0;

  const massLossKg = input.weightBeforeKg - input.weightAfterKg;
  const drunkL = input.fluidDrunkMl / ML_PER_LITRE;
  const urineL = (input.urineMl ?? 0) / ML_PER_LITRE;
  const sweatLossL = massLossKg + drunkL - urineL;
  if (!Number.isFinite(sweatLossL)) return 0;

  const hours = durationMinutes / MINUTES_PER_HOUR;
  return roundTo(Math.max(0, sweatLossL / hours), 2);
}

// ---------------------------------------------------------------------------
// Carbohydrate loading
// ---------------------------------------------------------------------------

/** Loading intensity warranted by the expected race duration. */
function carbLoadIntensityFor(raceDurationSeconds: number): CarbLoadIntensity {
  if (raceDurationSeconds < CARB_LOAD_MODERATE_MIN_SECONDS) return 'none';
  if (raceDurationSeconds <= CARB_LOAD_FULL_MIN_SECONDS) return 'moderate';
  return 'full';
}

/**
 * Ramp the daily target so the day before the race sits at the top of the range
 * and earlier days sit lower.
 */
function rampedCarbGPerKg(range: CarbLoadRange, daysBefore: number): number {
  if (range.dayCount <= 1) return range.maxGPerKg;
  const fraction = (range.dayCount - daysBefore) / (range.dayCount - 1);
  return range.minGPerKg + fraction * (range.maxGPerKg - range.minGPerKg);
}

function carbLoadDayNotes(
  intensity: CarbLoadIntensity,
  range: CarbLoadRange,
  daysBefore: number,
  gain: [number, number],
): FuelMessage[] {
  const notes: FuelMessage[] = [];
  const bounds = { min: range.minGPerKg, max: range.maxGPerKg };

  if (intensity === 'none') {
    notes.push(msg('carbLoad.notes.noLoadNeeded', bounds));
  } else if (daysBefore === range.dayCount) {
    notes.push(msg('carbLoad.notes.firstLoadingDay', bounds));
  } else {
    notes.push(msg('carbLoad.notes.loadingContinues', bounds));
  }

  notes.push(msg('carbLoad.notes.spreadOverMeals'));
  notes.push(msg('carbLoad.notes.liquidCarbs'));

  if (daysBefore === 1) {
    notes.push(msg('carbLoad.notes.lastDayFibre'));
    if (intensity !== 'none') {
      notes.push(
        msg('carbLoad.notes.expectedScaleGain', { low: gain[0], high: gain[1] }),
      );
    }
  } else {
    notes.push(msg('carbLoad.notes.startCuttingFibre'));
  }

  return notes;
}

function carbLoadGuidance(
  intensity: CarbLoadIntensity,
  range: CarbLoadRange,
  weightKg: number,
  gain: [number, number],
): FuelMessage[] {
  const proteinMin = roundToNearest(PROTEIN_MIN_G_PER_KG * weightKg, 5);
  const proteinMax = roundToNearest(PROTEIN_MAX_G_PER_KG * weightKg, 5);
  const bounds = { min: range.minGPerKg, max: range.maxGPerKg };

  const guidance: FuelMessage[] = [];

  if (intensity === 'none') {
    guidance.push(msg('carbLoad.guidance.noProtocol', bounds));
  } else if (intensity === 'moderate') {
    guidance.push(
      msg('carbLoad.guidance.moderate', { ...bounds, days: range.dayCount }),
    );
  } else {
    guidance.push(msg('carbLoad.guidance.full', bounds));
  }

  guidance.push(msg('carbLoad.guidance.cutFibre'));
  guidance.push(msg('carbLoad.guidance.keepFatLow'));
  guidance.push(
    msg('carbLoad.guidance.protein', {
      minPerKg: PROTEIN_MIN_G_PER_KG,
      maxPerKg: PROTEIN_MAX_G_PER_KG,
      minGrams: proteinMin,
      maxGrams: proteinMax,
    }),
  );
  guidance.push(msg('carbLoad.guidance.taper'));
  if (intensity !== 'none') {
    guidance.push(
      msg('carbLoad.guidance.scaleGain', { low: gain[0], high: gain[1] }),
    );
  }
  guidance.push(msg('carbLoad.guidance.drinkEnough'));
  guidance.push(msg('carbLoad.guidance.nothingNew'));

  return guidance;
}

/**
 * Build the carbohydrate-loading plan for the days before the race, keyed off
 * expected race duration, plus the race-morning meal. Day targets are rounded
 * to the nearest 5 g.
 */
export function buildCarbLoadPlan(
  profile: AthleteProfile,
  raceDurationSeconds: number,
  raceDateIso: string,
): CarbLoadPlan {
  const weightKg = resolveWeightKg(profile.weightKg);
  const intensity = carbLoadIntensityFor(sanitizeSeconds(raceDurationSeconds));
  const range = CARB_LOAD_RANGES[intensity];
  const gain = EXPECTED_WEIGHT_GAIN_KG[intensity];
  const raceDate = parseLocalIsoDate(raceDateIso);

  const days: CarbLoadDay[] = [];
  for (let daysBefore = range.dayCount; daysBefore >= 1; daysBefore--) {
    const date = raceDate ? shiftDays(raceDate, -daysBefore) : null;
    const carbGrams = roundToNearest(rampedCarbGPerKg(range, daysBefore) * weightKg, 5);
    const pool = FOOD_CATALOGUE.filter((food) => daysBefore > 1 || food.lastDayFriendly);
    days.push({
      daysBefore,
      dateIso: date ? toLocalIsoDate(date) : '',
      carbGrams,
      carbGramsPerKg: roundTo(carbGrams / weightKg, 1),
      notes: carbLoadDayNotes(intensity, range, daysBefore, gain),
      exampleFoods: selectExampleFoods(
        carbGrams,
        pool,
        CARB_LOAD_MAX_DISTINCT_FOODS,
        CARB_LOAD_MAX_FOOD_REPEATS,
      ),
    });
  }

  const morningCarbGrams = roundToNearest(RACE_MORNING_CARB_G_PER_KG * weightKg, 5);
  const raceMorning: RaceMorningMeal = {
    hoursBefore: RACE_MORNING_HOURS_BEFORE,
    carbGrams: morningCarbGrams,
    carbGramsPerKg: roundTo(morningCarbGrams / weightKg, 1),
    notes: [
      msg('carbLoad.morning.range', {
        gPerKg: RACE_MORNING_CARB_G_PER_KG,
        hours: RACE_MORNING_HOURS_BEFORE,
      }),
      msg('carbLoad.morning.lowFibre'),
      msg('carbLoad.morning.topUp'),
      msg('carbLoad.morning.sipFluid'),
    ],
    exampleFoods: selectExampleFoods(
      morningCarbGrams,
      FOOD_CATALOGUE.filter((food) => food.raceMorningFriendly),
      RACE_MORNING_MAX_DISTINCT_FOODS,
      RACE_MORNING_MAX_FOOD_REPEATS,
    ),
  };

  return {
    intensity,
    days,
    raceMorning,
    guidance: carbLoadGuidance(intensity, range, weightKg, gain),
    expectedWeightGainKg: [gain[0], gain[1]],
  };
}

// ---------------------------------------------------------------------------
// Hydration
// ---------------------------------------------------------------------------

function preLoadSodiumMg(fluidMl: number): number {
  return roundToNearest(
    clamp(fluidMl * PRE_LOAD_SODIUM_MG_PER_ML, MIN_PRE_LOAD_SODIUM_MG, MAX_PRE_LOAD_SODIUM_MG),
    50,
  );
}

/**
 * Build the pre-race and in-race hydration plan. A measured sweat rate on the
 * profile is always preferred over the model estimate. Fluid targets replace
 * 70% of estimated losses, held between 300 and 800 ml/h.
 */
export function buildHydrationPlan(
  profile: AthleteProfile,
  conditions: RaceConditions,
  raceDurationSeconds: number,
  avgPaceMinPerKm: number,
): HydrationPlan {
  const weightKg = resolveWeightKg(profile.weightKg);
  const hours = sanitizeSeconds(raceDurationSeconds) / SECONDS_PER_HOUR;

  const measured = profile.sweatRateLPerH;
  let estimatedSweatRateLPerH: number;
  let sweatRateIsMeasured: boolean;
  if (typeof measured === 'number' && Number.isFinite(measured) && measured > 0) {
    estimatedSweatRateLPerH = roundTo(measured, 2);
    sweatRateIsMeasured = true;
  } else {
    estimatedSweatRateLPerH = estimateSweatRate(profile, conditions, avgPaceMinPerKm);
    sweatRateIsMeasured = false;
  }

  const estimatedSweatLossL = roundTo(estimatedSweatRateLPerH * hours, 2);

  // A short race is capped below what sweat losses alone would suggest; see
  // SHORT_RACE_FLUID_CAPS.
  const shortRaceCap = SHORT_RACE_FLUID_CAPS.find(
    (cap) => sanitizeSeconds(raceDurationSeconds) < cap.maxDurationSeconds,
  );

  const inRaceFluidMlPerHour = roundToNearest(
    clamp(
      estimatedSweatRateLPerH * ML_PER_LITRE * FLUID_REPLACEMENT_FRACTION,
      MIN_IN_RACE_FLUID_ML_PER_H,
      shortRaceCap?.fluidMlPerHour ?? MAX_IN_RACE_FLUID_ML_PER_H,
    ),
    10,
  );

  const sweatSodiumMgPerL = resolveSweatSodiumMgPerL(profile.sweatSodiumMgPerL);
  const inRaceSodiumMgPerHour = roundToNearest(
    clamp(
      estimatedSweatRateLPerH * sweatSodiumMgPerL * SODIUM_REPLACEMENT_FRACTION,
      MIN_IN_RACE_SODIUM_MG_PER_H,
      shortRaceCap?.sodiumMgPerHour ?? MAX_IN_RACE_SODIUM_MG_PER_H,
    ),
    50,
  );

  const plannedFluidL = (inRaceFluidMlPerHour / ML_PER_LITRE) * hours;
  const projectedBodyMassLossPct = roundTo(
    ((estimatedSweatLossL - plannedFluidL) / weightKg) * 100,
    1,
  );

  const dayBeforeFluidMl = roundToNearest(DAY_BEFORE_FLUID_ML_PER_KG * weightKg, 100);
  const fourHourFluidMl = roundToNearest(PRE_RACE_4H_ML_PER_KG * weightKg, 10);
  const twoHourFluidMl = roundToNearest(PRE_RACE_2H_ML_PER_KG * weightKg, 10);

  const preRace: HydrationStep[] = [
    {
      labelMessage: msg('hydration.step.hoursBefore', { hours: 4 }),
      hoursBefore: 4,
      fluidMl: fourHourFluidMl,
      sodiumMg: preLoadSodiumMg(fourHourFluidMl),
      notes: [
        msg('hydration.notes.preLoadSodium'),
        msg('hydration.notes.dayBeforeSpread', { ml: dayBeforeFluidMl }),
      ],
    },
    {
      labelMessage: msg('hydration.step.hoursBefore', { hours: 2 }),
      hoursBefore: 2,
      fluidMl: twoHourFluidMl,
      sodiumMg: preLoadSodiumMg(twoHourFluidMl),
      notes: [
        msg('hydration.notes.twoHourConditional'),
        msg('hydration.notes.stopVolumes'),
      ],
    },
    {
      labelMessage: msg('hydration.step.minutesBefore', {
        minutes: PRE_RACE_FINAL_TOP_UP_MINUTES,
      }),
      hoursBefore: roundTo(PRE_RACE_FINAL_TOP_UP_MINUTES / MINUTES_PER_HOUR, 2),
      fluidMl: PRE_RACE_FINAL_TOP_UP_ML,
      sodiumMg: 0,
      notes: [
        msg('hydration.notes.sipFinal'),
        msg('hydration.notes.topUpNotCatchUp'),
      ],
    },
  ];

  const warnings: FuelMessage[] = [];

  if (shortRaceCap) {
    warnings.push(msg('hydration.warnings.shortRace'));
  }

  if (projectedBodyMassLossPct > BODY_MASS_LOSS_WARNING_PCT) {
    warnings.push(
      msg('hydration.warnings.bodyMassLoss', {
        pct: projectedBodyMassLossPct,
        threshold: BODY_MASS_LOSS_WARNING_PCT,
      }),
    );
  }

  if (plannedFluidL > estimatedSweatLossL) {
    warnings.push({ id: HYPONATRAEMIA_WARNING_ID });
  }

  if (Number.isFinite(conditions.temperatureC) && conditions.temperatureC >= HEAT_WARNING_TEMPERATURE_C) {
    warnings.push(
      msg('hydration.warnings.heat', { temperature: conditions.temperatureC }),
    );
  }

  if (!sweatRateIsMeasured) {
    warnings.push(msg('hydration.warnings.sweatRateModelled'));
  }

  warnings.push(msg('hydration.warnings.drinkToThirst'));

  return {
    dayBeforeFluidMl,
    preRace,
    estimatedSweatRateLPerH,
    sweatRateIsMeasured,
    estimatedSweatLossL,
    inRaceFluidMlPerHour,
    inRaceSodiumMgPerHour,
    maxFluidMlPerHour: MAX_IN_RACE_FLUID_ML_PER_H,
    projectedBodyMassLossPct,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// In-race fuelling
// ---------------------------------------------------------------------------

/** Carbohydrate target in g/h for a given race duration. */
function carbsPerHourFor(raceDurationSeconds: number): number {
  for (const band of IN_RACE_CARB_BANDS) {
    if (raceDurationSeconds < band.maxDurationSeconds) return band.carbsPerHour;
  }
  return IN_RACE_CARB_BANDS[IN_RACE_CARB_BANDS.length - 1].carbsPerHour;
}

function inRaceGuidance(
  carbsPerHour: number,
  totalCarbGrams: number,
  servingCount: number,
  carbGramsPerServing: number,
  durationMinutes: number,
  needsMultipleTransportableCarbs: boolean,
): FuelMessage[] {
  const guidance: FuelMessage[] = [];

  if (carbsPerHour === 0) {
    guidance.push(msg('inRace.guidance.noCarbsNeeded'));
    guidance.push(msg('inRace.guidance.practise'));
    return guidance;
  }

  if (carbsPerHour <= 15) {
    guidance.push(msg('inRace.guidance.mouthRinse', { carbsPerHour }));
  } else {
    guidance.push(
      msg('inRace.guidance.target', { carbsPerHour, total: totalCarbGrams }),
    );
  }

  if (servingCount > 0) {
    const intervalMinutes = Math.max(1, Math.round(durationMinutes / servingCount));
    guidance.push(
      msg('inRace.guidance.servings', {
        count: servingCount,
        grams: carbGramsPerServing,
        interval: intervalMinutes,
      }),
    );
  }

  guidance.push(msg('inRace.guidance.drinkCounts'));

  if (carbsPerHour >= 30) {
    guidance.push(msg('inRace.guidance.startEarly'));
  }

  guidance.push(msg('inRace.guidance.gelsWithWater'));

  if (needsMultipleTransportableCarbs) {
    const limit = SINGLE_TRANSPORTABLE_CARB_LIMIT_G_PER_H;
    guidance.push(msg('inRace.guidance.multipleTransportable', { limit }));
    guidance.push(msg('inRace.guidance.gutTraining', { limit }));
  }

  guidance.push(msg('inRace.guidance.practise'));

  return guidance;
}

/**
 * Build in-race carbohydrate, fluid and sodium targets for the whole race and
 * per hour, plus the number of gels or chews to carry.
 */
export function buildInRaceFuelTargets(input: FuelingPlanInput): InRaceFuelTargets {
  const raceDurationSeconds = sanitizeSeconds(input.raceDurationSeconds);
  const hours = raceDurationSeconds / SECONDS_PER_HOUR;

  const carbsPerHour = carbsPerHourFor(raceDurationSeconds);
  const totalCarbGrams = roundToNearest(carbsPerHour * hours, 5);

  const hydration = buildHydrationPlan(
    input.profile,
    input.conditions,
    raceDurationSeconds,
    input.avgPaceMinPerKm,
  );
  const fluidMlPerHour = hydration.inRaceFluidMlPerHour;
  const sodiumMgPerHour = hydration.inRaceSodiumMgPerHour;

  const carbGramsPerServing = resolveCarbGramsPerServing(input.carbGramsPerServing);
  // Round rather than ceil. A 1:52 half needs about 55 g, and rounding up to
  // three 25 g gels would schedule 75 g — 40 g/h against a 30 g/h target. Two
  // gels lands much closer to the plan, and the guidance tells the runner to
  // pocket a spare on top of the planned number.
  const servingCount =
    totalCarbGrams > 0
      ? Math.max(1, Math.round(totalCarbGrams / carbGramsPerServing))
      : 0;
  const needsMultipleTransportableCarbs =
    carbsPerHour > SINGLE_TRANSPORTABLE_CARB_LIMIT_G_PER_H;

  return {
    raceDurationSeconds,
    carbsPerHour,
    totalCarbGrams,
    fluidMlPerHour,
    totalFluidMl: roundToNearest(fluidMlPerHour * hours, 10),
    sodiumMgPerHour,
    totalSodiumMg: roundToNearest(sodiumMgPerHour * hours, 50),
    servingCount,
    carbGramsPerServing,
    needsMultipleTransportableCarbs,
    guidance: inRaceGuidance(
      carbsPerHour,
      totalCarbGrams,
      servingCount,
      carbGramsPerServing,
      hours * MINUTES_PER_HOUR,
      needsMultipleTransportableCarbs,
    ),
  };
}

/**
 * Build the complete fuelling plan: carbohydrate loading, hydration and in-race
 * targets for one athlete, one race duration and one forecast.
 */
export function buildFuelingPlan(input: FuelingPlanInput): FuelingPlan {
  return {
    carbLoad: buildCarbLoadPlan(input.profile, input.raceDurationSeconds, input.raceDateIso),
    hydration: buildHydrationPlan(
      input.profile,
      input.conditions,
      input.raceDurationSeconds,
      input.avgPaceMinPerKm,
    ),
    inRace: buildInRaceFuelTargets(input),
    disclaimer: msg(DISCLAIMER_ID),
  };
}
