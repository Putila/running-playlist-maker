import type { TrackPoint } from '../types/index.ts';
import type { GpxWaypoint } from './gpx.ts';
import type { TimeTableEntry } from './timing.ts';
import { nearestPointOnTrack } from './geo.ts';
import { distanceToTime, timeToDistance, totalTimeFromTable } from './timing.ts';
import type { FuelMessage } from './fueling.ts';

export type StationKind = 'drink' | 'cheer' | 'startFinish' | 'other';

export interface RaceStation {
  id: string; // stable slug, e.g. 'drink-1-4500'
  name: string;
  kind: StationKind;
  lat: number;
  lon: number;
  distance: number; // meters from start along the route
  /** true when distance came from the waypoint's own km label, false when map-matched. */
  distanceFromLabel: boolean;
  description: string;
  /** true when the description or name mentions a gel / energy product. */
  hasGel: boolean;
}

export interface StationTiming {
  station: RaceStation;
  elapsedSeconds: number;
  /** Wall-clock time when a race start time is supplied, else null. */
  clockTime: string | null;
}

export type FuelItemKind = 'gel' | 'drink' | 'water' | 'electrolyte';

export interface ScheduledFuelItem {
  id: string;
  kind: FuelItemKind;
  distance: number; // meters
  elapsedSeconds: number;
  clockTime: string | null;
  /**
   * Message identifiers rather than prose, so the schedule can be rendered in
   * any language. These strings surface in two places — the Fuel tab's in-race
   * schedule and the Plan tab's race timeline — and building them in English
   * here left "Gel 2 of 5" sitting inside an otherwise Finnish screen.
   */
  label: FuelMessage;
  detail: FuelMessage;
  station: RaceStation | null;
  carbGrams: number;
  fluidMl: number;
  sodiumMg: number;
}

export interface FuelScheduleInput {
  stations: RaceStation[];
  timeTable: TimeTableEntry[];
  totalDistance: number; // meters
  /** From src/utils/fueling.ts buildInRaceFuelTargets(). */
  targets: {
    servingCount: number;
    carbGramsPerServing: number;
    fluidMlPerHour: number;
    sodiumMgPerHour: number;
    carbsPerHour: number;
  };
  raceStartTime?: string; // 'HH:MM'
}

/** A waypoint further than this from every track vertex is not on the route. */
const MAX_MAP_MATCH_OFFSET_METERS = 400;

/** How far a gel may be moved to line it up with a drink station. */
const GEL_SNAP_WINDOW_METERS = 1500;

/** No gel before this much elapsed time; the stomach is still settling. */
const GEL_EARLIEST_SECONDS = 900;

/** No gel inside this much of the finish; it would not be absorbed in time. */
const GEL_FINISH_BUFFER_METERS = 1500;

/** Realistic ceiling for what one cup grabbed on the move delivers. */
const MAX_FLUID_PER_STATION_ML = 250;

const SECONDS_PER_DAY = 86_400;

// Keyword patterns are matched against lowercased text. Word-start boundaries
// keep 'gel' out of 'angel' while still matching Finnish compounds such as
// 'juomapiste' and 'energiageeli'.
const GEL_PATTERNS = [
  /\bgels?\b/,
  /geeli/,
  /energy drink/,
  /energy bar/,
  /sports drink/,
  /energiajuoma/,
  /isotonic/,
];

const DRINK_PATTERNS = [
  ...GEL_PATTERNS,
  /\bdrink/,
  /\bwater/,
  /juoma/,
  /\bvesi/,
  /aid station/,
  /refreshment/,
];

const CHEER_PATTERNS = [/\bcheer/, /kannustus/, /\bsupporter/];

const START_FINISH_PATTERNS = [/\bstart/, /\bfinish/, /\bmaali/, /\blähtö/];

const KIND_SLUGS = {
  drink: 'drink',
  cheer: 'cheer',
  startFinish: 'startfinish',
  other: 'other',
} as const;

const KIND_SORT_RANK = { gel: 0, drink: 1, water: 1, electrolyte: 1 } as const;

/**
 * Matches a kilometer label either as 'km 4,5' or as '4,5 km'. Whichever form
 * appears first in the string wins.
 */
const KM_LABEL_PATTERN =
  /\bkm\s*(-?\d+(?:[.,]\d+)?)|(-?\d+(?:[.,]\d+)?)\s*km\b/i;

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

function matchesAny(text: string, patterns: readonly RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

/**
 * Parse an 'HH:MM' race start time into seconds since midnight. An empty or
 * omitted value yields null; anything else that is not a valid 24 h time throws.
 */
function parseClockStart(raceStartTime: string | undefined): number | null {
  if (raceStartTime === undefined) return null;
  const trimmed = raceStartTime.trim();
  if (trimmed === '') return null;

  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid race start time: "${raceStartTime}". Expected "HH:MM".`);
  }
  const hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  if (hours > 23 || minutes > 59) {
    throw new Error(`Invalid race start time: "${raceStartTime}". Expected "HH:MM".`);
  }
  return hours * 3600 + minutes * 60;
}

/**
 * Format seconds since midnight as 'HH:MM' in 24 h time, wrapping past
 * midnight. Seconds within the minute are truncated, not rounded.
 */
function formatClockTime(secondsSinceMidnight: number): string {
  const wrapped =
    ((Math.floor(secondsSinceMidnight) % SECONDS_PER_DAY) + SECONDS_PER_DAY) %
    SECONDS_PER_DAY;
  const hours = Math.floor(wrapped / 3600);
  const minutes = Math.floor((wrapped % 3600) / 60);
  return `${pad2(hours)}:${pad2(minutes)}`;
}

function clockTimeAt(startSeconds: number | null, elapsedSeconds: number): string | null {
  if (startSeconds === null) return null;
  return formatClockTime(startSeconds + elapsedSeconds);
}

/**
 * Read a distance in meters out of a waypoint description. Accepts comma or dot
 * decimals, an optional space around 'km', and 'km' either before or after the
 * number, so '4,5 km', '4.5km', 'km 4,5' and '10,9 km // Dexal energy gel' all
 * resolve. When several labels appear the first one wins. Returns null when the
 * description holds no distance; a bare number without a 'km' token does not
 * count as one.
 */
export function parseDistanceFromDescription(description: string): number | null {
  if (!description) return null;

  const match = KM_LABEL_PATTERN.exec(description);
  if (!match) return null;

  const raw = match[1] ?? match[2];
  const km = Number.parseFloat(raw.replace(',', '.'));
  if (!Number.isFinite(km) || km < 0) return null;

  return Math.round(km * 1000);
}

/**
 * Classify a waypoint from its name and description. Drink wins over cheer,
 * cheer wins over start/finish, so a cheering point that merely mentions the
 * start of another race stays a cheering point. Matching is case-insensitive
 * and covers the Finnish words used by Finnish race organisers.
 */
export function classifyStation(name: string, description: string): StationKind {
  const text = `${name} ${description}`.toLowerCase();

  if (matchesAny(text, DRINK_PATTERNS)) return 'drink';
  if (matchesAny(text, CHEER_PATTERNS)) return 'cheer';
  if (matchesAny(text, START_FINISH_PATTERNS)) return 'startFinish';
  return 'other';
}

/**
 * Turn GPX waypoints into race stations positioned along the route. A
 * waypoint's own km label is trusted first; without one the waypoint is
 * map-matched to the nearest track vertex, and waypoints that sit more than
 * 400 m from the route are dropped. Distances are clamped to the route length
 * and the result is sorted by ascending distance. Returns [] when there are no
 * track points to position against.
 */
export function parseStationsFromWaypoints(
  waypoints: GpxWaypoint[],
  trackPoints: TrackPoint[],
): RaceStation[] {
  if (trackPoints.length === 0) return [];

  const routeLength = trackPoints[trackPoints.length - 1].distanceFromStart;
  const placed: Omit<RaceStation, 'id'>[] = [];

  for (const waypoint of waypoints) {
    const name = (waypoint.name ?? '').trim();
    const description = (waypoint.description ?? '').trim();
    const labelDistance = parseDistanceFromDescription(description);

    let distance: number;
    let distanceFromLabel: boolean;

    if (labelDistance !== null) {
      distance = clamp(labelDistance, 0, routeLength);
      distanceFromLabel = true;
    } else {
      const nearest = nearestPointOnTrack(trackPoints, waypoint.lat, waypoint.lon);
      if (!(nearest.offsetMeters <= MAX_MAP_MATCH_OFFSET_METERS)) continue;
      distance = clamp(nearest.distanceFromStart, 0, routeLength);
      distanceFromLabel = false;
    }

    const kind = classifyStation(name, description);
    placed.push({
      name,
      kind,
      lat: waypoint.lat,
      lon: waypoint.lon,
      distance,
      distanceFromLabel,
      description,
      hasGel: matchesAny(`${name} ${description}`.toLowerCase(), GEL_PATTERNS),
    });
  }

  placed.sort((a, b) => a.distance - b.distance);

  const countPerKind: Record<StationKind, number> = {
    drink: 0,
    cheer: 0,
    startFinish: 0,
    other: 0,
  };

  return placed.map((station) => {
    countPerKind[station.kind] += 1;
    const ordinal = countPerKind[station.kind];
    return {
      ...station,
      id: `${KIND_SLUGS[station.kind]}-${ordinal}-${Math.round(station.distance)}`,
    };
  });
}

/**
 * Work out when the runner reaches each station. Elapsed times come from the
 * race's distance/time curve; clock times are only filled in when a race start
 * time is supplied. The input order is preserved.
 */
export function buildStationTimings(
  stations: RaceStation[],
  timeTable: TimeTableEntry[],
  raceStartTime?: string,
): StationTiming[] {
  const startSeconds = parseClockStart(raceStartTime);

  return stations.map((station) => {
    const elapsedSeconds = distanceToTime(station.distance, timeTable);
    return {
      station,
      elapsedSeconds,
      clockTime: clockTimeAt(startSeconds, elapsedSeconds),
    };
  });
}

interface PlannedGel {
  distance: number;
  elapsedSeconds: number;
  station: RaceStation | null;
}

/**
 * Space the requested gels evenly through the race by time, then pull each one
 * onto the nearest unused drink station within 1.5 km so it can be washed down
 * with water. Gels stay out of the first 15 minutes and the last 1.5 km, and no
 * two gels land on the same station.
 */
function planGels(
  servingCount: number,
  drinkStations: RaceStation[],
  timeTable: TimeTableEntry[],
  totalDistance: number,
): PlannedGel[] {
  const totalTime = totalTimeFromTable(timeTable);
  const servings = Math.max(0, Math.floor(servingCount));
  const latestDistance = totalDistance - GEL_FINISH_BUFFER_METERS;
  if (servings === 0 || latestDistance <= 0) return [];

  const latestSeconds = distanceToTime(latestDistance, timeTable);
  if (latestSeconds < GEL_EARLIEST_SECONDS) return [];

  const interval = totalTime / (servings + 1);
  const usedStationIds = new Set<string>();
  const planned: PlannedGel[] = [];

  for (let i = 0; i < servings; i++) {
    const targetSeconds = clamp(interval * (i + 1), GEL_EARLIEST_SECONDS, latestSeconds);
    const targetDistance = timeToDistance(targetSeconds, timeTable);

    let bestStation: RaceStation | null = null;
    let bestGap = Infinity;
    let bestElapsed = 0;

    for (const station of drinkStations) {
      if (usedStationIds.has(station.id)) continue;
      if (station.distance > latestDistance) continue;
      const stationElapsed = distanceToTime(station.distance, timeTable);
      if (stationElapsed < GEL_EARLIEST_SECONDS) continue;
      const gap = Math.abs(station.distance - targetDistance);
      if (gap <= GEL_SNAP_WINDOW_METERS && gap < bestGap) {
        bestStation = station;
        bestGap = gap;
        bestElapsed = stationElapsed;
      }
    }

    if (bestStation) {
      usedStationIds.add(bestStation.id);
      planned.push({
        distance: bestStation.distance,
        elapsedSeconds: bestElapsed,
        station: bestStation,
      });
    } else {
      planned.push({
        distance: targetDistance,
        elapsedSeconds: targetSeconds,
        station: null,
      });
    }
  }

  planned.sort((a, b) => a.distance - b.distance);
  return planned;
}

/**
 * Lay a fueling plan onto the race: gels timed on the clock and snapped to
 * drink stations where possible, plus one drink item per drink station whose
 * fluid and sodium follow the hourly targets over the time since the previous
 * drink station. Per-station fluid is capped at 250 ml. The result is sorted by
 * distance, with a gel listed before the drink it is taken with. Returns [] when
 * the time table or the total distance describe no race to fuel.
 */
export function buildRaceFuelSchedule(input: FuelScheduleInput): ScheduledFuelItem[] {
  const { stations, timeTable, totalDistance, targets, raceStartTime } = input;
  const startSeconds = parseClockStart(raceStartTime);
  const totalTime = totalTimeFromTable(timeTable);
  if (totalTime <= 0 || totalDistance <= 0) return [];

  const drinkStations = stations
    .filter((station) => station.kind === 'drink')
    .sort((a, b) => a.distance - b.distance);

  const items: ScheduledFuelItem[] = [];

  const gels = planGels(targets.servingCount, drinkStations, timeTable, totalDistance);
  const carbGrams = Math.max(0, targets.carbGramsPerServing);

  gels.forEach((gel, index) => {
    const detail: FuelMessage = gel.station
      ? {
          id: 'fuel.schedule.gelAtStation',
          values: { station: gel.station.name, grams: Math.round(carbGrams) },
        }
      : {
          id: 'fuel.schedule.gelCarried',
          values: { grams: Math.round(carbGrams) },
        };
    items.push({
      id: `gel-${index + 1}-${Math.round(gel.distance)}`,
      kind: 'gel',
      distance: gel.distance,
      elapsedSeconds: gel.elapsedSeconds,
      clockTime: clockTimeAt(startSeconds, gel.elapsedSeconds),
      label: {
        id: 'fuel.schedule.gelLabel',
        values: { index: index + 1, total: gels.length },
      },
      detail,
      station: gel.station,
      carbGrams,
      fluidMl: 0,
      sodiumMg: 0,
    });
  });

  const fluidPerHour = Math.max(0, targets.fluidMlPerHour);
  const sodiumPerHour = Math.max(0, targets.sodiumMgPerHour);
  let previousElapsed = 0;

  drinkStations.forEach((station, index) => {
    const elapsedSeconds = distanceToTime(station.distance, timeTable);
    const gapHours = Math.max(0, elapsedSeconds - previousElapsed) / 3600;
    previousElapsed = elapsedSeconds;

    const fluidMl = Math.round(Math.min(MAX_FLUID_PER_STATION_ML, fluidPerHour * gapHours));
    const sodiumMg = Math.round(sodiumPerHour * gapHours);

    items.push({
      id: `drink-${index + 1}-${Math.round(station.distance)}`,
      kind: 'drink',
      distance: station.distance,
      elapsedSeconds,
      clockTime: clockTimeAt(startSeconds, elapsedSeconds),
      label: {
        id: 'fuel.schedule.drinkLabel',
        values: { index: index + 1, total: drinkStations.length },
      },
      // Two ids rather than one with an optional clause: a trailing ", 0 mg
      // sodium" is noise, and a language may not put the addition last.
      detail:
        sodiumMg > 0
          ? {
              id: 'fuel.schedule.drinkWithSodium',
              values: { station: station.name, ml: fluidMl, sodium: sodiumMg },
            }
          : {
              id: 'fuel.schedule.drink',
              values: { station: station.name, ml: fluidMl },
            },
      station,
      carbGrams: 0,
      fluidMl,
      sodiumMg,
    });
  });

  items.sort(
    (a, b) => a.distance - b.distance || KIND_SORT_RANK[a.kind] - KIND_SORT_RANK[b.kind],
  );

  return items;
}
