import { describe, it, expect } from 'vitest';
import {
  parseDistanceFromDescription,
  classifyStation,
  parseStationsFromWaypoints,
  buildStationTimings,
  buildRaceFuelSchedule,
} from '../raceSchedule.ts';
import type { RaceStation } from '../raceSchedule.ts';
import { computeCumulativeDistances } from '../geo.ts';
import { parseGpxFile } from '../gpx.ts';
import { buildTimeTableFromPaces } from '../timing.ts';
import { generateDefaultPaces } from '../pace.ts';
import type { GpxWaypoint } from '../gpx.ts';
import type { TimeTableEntry } from '../timing.ts';
import type { TrackPoint } from '../../types/index.ts';
// The real Helsinki Half Marathon route, loaded as text by Vite.
import REAL_GPX from '../../../public/examplemaps/helsinkihalf2026.gpx?raw';

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

/** One meter of latitude in degrees, using the same earth radius as geo.ts. */
const LAT_DEG_PER_METER = 1 / 111_194.9;

/** A straight north-bound track with `spacingMeters` between vertices. */
function straightTrack(pointCount: number, spacingMeters = 1000): TrackPoint[] {
  const coords: { lat: number; lon: number }[] = [];
  for (let i = 0; i < pointCount; i++) {
    coords.push({ lat: 60 + i * spacingMeters * LAT_DEG_PER_METER, lon: 24.94 });
  }
  const distances = computeCumulativeDistances(coords);
  return coords.map((c, i) => ({
    lat: c.lat,
    lon: c.lon,
    elevation: 0,
    distanceFromStart: distances[i],
  }));
}

function waypoint(
  name: string,
  description: string,
  lat: number,
  lon: number,
): GpxWaypoint {
  return { name, description, lat, lon };
}

function station(
  name: string,
  distance: number,
  kind: RaceStation['kind'] = 'drink',
): RaceStation {
  return {
    id: `${kind}-${name}-${distance}`,
    name,
    kind,
    lat: 60,
    lon: 24.94,
    distance,
    distanceFromLabel: true,
    description: '',
    hasGel: false,
  };
}

/** An even-pace curve: `totalDistance` meters covered in `totalTime` seconds. */
function linearTable(totalDistance: number, totalTime: number): TimeTableEntry[] {
  return [
    { distance: 0, cumulativeTime: 0 },
    { distance: totalDistance, cumulativeTime: totalTime },
  ];
}

const HALF_TARGETS = {
  servingCount: 3,
  carbGramsPerServing: 25,
  fluidMlPerHour: 500,
  sodiumMgPerHour: 300,
  carbsPerHour: 60,
};

// ---------------------------------------------------------------------------
// parseDistanceFromDescription
// ---------------------------------------------------------------------------

describe('parseDistanceFromDescription', () => {
  it('parses a Finnish comma decimal', () => {
    expect(parseDistanceFromDescription('4,5 km')).toBe(4500);
  });

  it('parses a dot decimal', () => {
    expect(parseDistanceFromDescription('4.5 km')).toBe(4500);
  });

  it('parses without a space before km', () => {
    expect(parseDistanceFromDescription('7,4km')).toBe(7400);
  });

  it('parses a whole number', () => {
    expect(parseDistanceFromDescription('18 km')).toBe(18_000);
  });

  it('ignores extra text after the " // " suffix', () => {
    expect(parseDistanceFromDescription('10,9 km // Dexal energy gel')).toBe(10_900);
  });

  it('parses the km prefix form', () => {
    expect(parseDistanceFromDescription('km 4,5')).toBe(4500);
  });

  it('is case-insensitive about the km token', () => {
    expect(parseDistanceFromDescription('KM 12')).toBe(12_000);
    expect(parseDistanceFromDescription('12,5 KM')).toBe(12_500);
  });

  it('takes the first label when several are present', () => {
    expect(parseDistanceFromDescription('15,9 km / 17,8 km')).toBe(15_900);
  });

  it('parses a label followed by unrelated words', () => {
    expect(parseDistanceFromDescription('10 km start location')).toBe(10_000);
  });

  it('returns 0 meters for a zero label', () => {
    expect(parseDistanceFromDescription('0 km')).toBe(0);
  });

  it('rounds sub-meter precision to whole meters', () => {
    expect(parseDistanceFromDescription('21,0975 km')).toBe(21_098);
  });

  it('returns null for an empty description', () => {
    expect(parseDistanceFromDescription('')).toBeNull();
  });

  it('returns null for a description with no distance', () => {
    expect(parseDistanceFromDescription('Drinking water and bananas')).toBeNull();
  });

  it('ignores a bare number with no km token', () => {
    expect(parseDistanceFromDescription('4,5')).toBeNull();
    expect(parseDistanceFromDescription('station 4')).toBeNull();
  });

  it('ignores a km token with no number', () => {
    expect(parseDistanceFromDescription('no km marker here')).toBeNull();
  });

  it('does not match km inside another word', () => {
    expect(parseDistanceFromDescription('5 kilometres in')).toBeNull();
  });

  it('returns null for a negative distance', () => {
    expect(parseDistanceFromDescription('-4 km')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// classifyStation
// ---------------------------------------------------------------------------

describe('classifyStation', () => {
  it('classifies a numbered drinking station', () => {
    expect(classifyStation('Drinking Station 1', '4,5 km')).toBe('drink');
  });

  it('classifies a sponsored drinking station', () => {
    expect(classifyStation('Björn Borg Drinking Station', '18,1 km')).toBe('drink');
  });

  it('classifies a gel handout as a drink station', () => {
    expect(classifyStation('Dexal Drinking Station', '10,9 km // Dexal energy gel')).toBe(
      'drink',
    );
    expect(classifyStation('Photo Point', 'free energy gel handout')).toBe('drink');
  });

  it('classifies Finnish drink stations', () => {
    expect(classifyStation('Juomapiste 2', '')).toBe('drink');
    expect(classifyStation('Vesipiste', '')).toBe('drink');
  });

  it('classifies water and aid stations', () => {
    expect(classifyStation('Water Point', '')).toBe('drink');
    expect(classifyStation('Aid station 3', '')).toBe('drink');
  });

  it('classifies cheering points', () => {
    expect(classifyStation('Sound Vault Cheering Point', '0,5 km')).toBe('cheer');
    expect(classifyStation('Cheering Point 3', '6,8 km')).toBe('cheer');
    expect(classifyStation('Kannustuspiste', '')).toBe('cheer');
  });

  it('classifies start and finish', () => {
    expect(classifyStation('Start / Finish', '')).toBe('startFinish');
    expect(classifyStation('Start', '')).toBe('startFinish');
    expect(classifyStation('Finish', '')).toBe('startFinish');
    expect(classifyStation('Maali', '')).toBe('startFinish');
    expect(classifyStation('Lähtö', '')).toBe('startFinish');
  });

  it('prefers cheer over start/finish when a cheering point mentions a start', () => {
    expect(classifyStation('Cheering Point 4', '10 km start location')).toBe('cheer');
  });

  it('prefers drink over cheer when a cheering point hands out drinks', () => {
    expect(classifyStation('Cheering Point 5', 'water available')).toBe('drink');
  });

  it('is case-insensitive', () => {
    expect(classifyStation('DRINKING STATION', '')).toBe('drink');
    expect(classifyStation('CHEERING POINT', '')).toBe('cheer');
  });

  it('falls back to other', () => {
    expect(classifyStation('Toilets', 'portable toilets')).toBe('other');
    expect(classifyStation('', '')).toBe('other');
    expect(classifyStation('Bag Drop', '2,0 km')).toBe('other');
  });

  it('does not read "gel" out of an unrelated word', () => {
    expect(classifyStation('Angel Square', 'brass band')).toBe('other');
  });
});

// ---------------------------------------------------------------------------
// parseStationsFromWaypoints
// ---------------------------------------------------------------------------

describe('parseStationsFromWaypoints', () => {
  const track = straightTrack(11); // 10 km, vertices every 1000 m

  it('returns [] when there are no track points', () => {
    expect(
      parseStationsFromWaypoints([waypoint('Drinking Station 1', '4,5 km', 60, 24.94)], []),
    ).toEqual([]);
  });

  it('returns [] when there are no waypoints', () => {
    expect(parseStationsFromWaypoints([], track)).toEqual([]);
  });

  it('prefers the km label over the waypoint position', () => {
    // The coordinate sits at ~0 m along the route, but the label says 4,5 km.
    const stations = parseStationsFromWaypoints(
      [waypoint('Drinking Station 1', '4,5 km', 60, 24.94)],
      track,
    );

    expect(stations).toHaveLength(1);
    expect(stations[0].distance).toBe(4500);
    expect(stations[0].distanceFromLabel).toBe(true);
  });

  it('keeps a labelled waypoint even when it is nowhere near the route', () => {
    const stations = parseStationsFromWaypoints(
      [waypoint('Drinking Station 1', '4,5 km', 61.5, 23.7)],
      track,
    );

    expect(stations).toHaveLength(1);
    expect(stations[0].distance).toBe(4500);
  });

  it('map-matches an unlabelled waypoint near the route', () => {
    // 0.001 degrees of longitude at 60N is roughly 56 m.
    const stations = parseStationsFromWaypoints(
      [waypoint('Start / Finish', '', 60 + 3000 * LAT_DEG_PER_METER, 24.941)],
      track,
    );

    expect(stations).toHaveLength(1);
    expect(stations[0].distanceFromLabel).toBe(false);
    expect(stations[0].distance).toBeCloseTo(3000, 1);
    expect(stations[0].kind).toBe('startFinish');
  });

  it('skips an unlabelled waypoint further than 400 m from the route', () => {
    // 0.01 degrees of longitude at 60N is roughly 556 m.
    const stations = parseStationsFromWaypoints(
      [waypoint('Random Marker', 'no distance', 60 + 3000 * LAT_DEG_PER_METER, 24.95)],
      track,
    );

    expect(stations).toEqual([]);
  });

  it('keeps an unlabelled waypoint just inside the 400 m window', () => {
    // 0.006 degrees of longitude at 60N is roughly 334 m.
    const stations = parseStationsFromWaypoints(
      [waypoint('Water Point', '', 60 + 5000 * LAT_DEG_PER_METER, 24.946)],
      track,
    );

    expect(stations).toHaveLength(1);
    expect(stations[0].distance).toBeCloseTo(5000, 1);
  });

  it('clamps a label beyond the end of the route to the route length', () => {
    const stations = parseStationsFromWaypoints(
      [waypoint('Drinking Station 9', '99 km', 60, 24.94)],
      track,
    );

    expect(stations[0].distance).toBeCloseTo(10_000, 1);
  });

  it('sorts stations by ascending distance', () => {
    const stations = parseStationsFromWaypoints(
      [
        waypoint('Drinking Station 2', '7,4 km', 60, 24.94),
        waypoint('Start / Finish', '0 km', 60, 24.94),
        waypoint('Cheering Point 1', '2,5 km', 60, 24.94),
        waypoint('Drinking Station 1', '4,5 km', 60, 24.94),
      ],
      track,
    );

    expect(stations.map((s) => s.distance)).toEqual([0, 2500, 4500, 7400]);
    expect(stations.map((s) => s.kind)).toEqual([
      'startFinish',
      'cheer',
      'drink',
      'drink',
    ]);
  });

  it('builds stable per-kind ids that ascend with distance', () => {
    const stations = parseStationsFromWaypoints(
      [
        waypoint('Drinking Station 2', '7,4 km', 60, 24.94),
        waypoint('Drinking Station 1', '4,5 km', 60, 24.94),
        waypoint('Cheering Point 1', '2,5 km', 60, 24.94),
      ],
      track,
    );

    expect(stations.map((s) => s.id)).toEqual([
      'cheer-1-2500',
      'drink-1-4500',
      'drink-2-7400',
    ]);
    expect(new Set(stations.map((s) => s.id)).size).toBe(3);
  });

  it('flags gel stations and trims text', () => {
    const stations = parseStationsFromWaypoints(
      [
        waypoint('  Dexal Drinking Station ', ' 6,0 km // Dexal energy gel ', 60, 24.94),
        waypoint('Drinking Station 2', '7,4 km', 60, 24.94),
      ],
      track,
    );

    expect(stations[0].name).toBe('Dexal Drinking Station');
    expect(stations[0].description).toBe('6,0 km // Dexal energy gel');
    expect(stations[0].hasGel).toBe(true);
    expect(stations[1].hasGel).toBe(false);
  });

  it('keeps the waypoint coordinates untouched', () => {
    const stations = parseStationsFromWaypoints(
      [waypoint('Drinking Station 1', '4,5 km', 60.1675888, 24.9705212)],
      track,
    );

    expect(stations[0].lat).toBe(60.1675888);
    expect(stations[0].lon).toBe(24.9705212);
  });
});

// ---------------------------------------------------------------------------
// parseStationsFromWaypoints against the real Helsinki Half Marathon file
// ---------------------------------------------------------------------------

describe('parseStationsFromWaypoints (real GPX)', () => {
  const parsed = parseGpxFile(REAL_GPX);
  const stations = parseStationsFromWaypoints(parsed.waypoints, parsed.trackPoints);

  it('reads all 13 waypoints of the file', () => {
    expect(parsed.waypoints).toHaveLength(13);
    expect(parsed.trackPoints).toHaveLength(388);
    expect(stations).toHaveLength(13);
  });

  it('positions every station in ascending order along the route', () => {
    expect(stations.map((s) => [s.name, Math.round(s.distance)])).toEqual([
      ['Start / Finish', 0],
      ['Sound Vault Cheering Point', 500],
      ['Drinking Station 1', 4500],
      ['Björn Borg Cheering Point', 5200],
      ['Cheering Point 3', 6800],
      ['Drinking Station 2', 7400],
      ['Cheering Point 4', 10_000],
      ['Dexal Drinking Station', 10_900],
      ['Varte Cheering Point', 12_000],
      ['Drinking Station 4', 14_500],
      ['Cheering Point 6', 15_900],
      ['Björn Borg Drinking Station', 18_100],
      ['New Balance Cheering Point', 20_000],
    ]);
  });

  it('finds the five drinking stations', () => {
    const drinks = stations.filter((s) => s.kind === 'drink');
    expect(drinks.map((s) => s.name)).toEqual([
      'Drinking Station 1',
      'Drinking Station 2',
      'Dexal Drinking Station',
      'Drinking Station 4',
      'Björn Borg Drinking Station',
    ]);
    expect(drinks.map((s) => s.id)).toEqual([
      'drink-1-4500',
      'drink-2-7400',
      'drink-3-10900',
      'drink-4-14500',
      'drink-5-18100',
    ]);
  });

  it('finds the seven cheering points', () => {
    expect(stations.filter((s) => s.kind === 'cheer')).toHaveLength(7);
  });

  it('map-matches only the unlabelled start/finish waypoint', () => {
    const mapMatched = stations.filter((s) => !s.distanceFromLabel);
    expect(mapMatched).toHaveLength(1);
    expect(mapMatched[0].name).toBe('Start / Finish');
    expect(mapMatched[0].kind).toBe('startFinish');
    expect(mapMatched[0].distance).toBe(0);
  });

  it('flags only the Dexal station as handing out gels', () => {
    expect(stations.filter((s) => s.hasGel).map((s) => s.name)).toEqual([
      'Dexal Drinking Station',
    ]);
  });
});

// ---------------------------------------------------------------------------
// buildStationTimings
// ---------------------------------------------------------------------------

describe('buildStationTimings', () => {
  // 20 km at 5:00/km.
  const table = linearTable(20_000, 6000);
  const stations = [
    station('Start / Finish', 0, 'startFinish'),
    station('Drinking Station 1', 5000),
    station('Drinking Station 2', 15_000),
  ];

  it('returns [] for no stations', () => {
    expect(buildStationTimings([], table)).toEqual([]);
  });

  it('interpolates elapsed time from the time table', () => {
    const timings = buildStationTimings(stations, table);
    expect(timings.map((t) => t.elapsedSeconds)).toEqual([0, 1500, 4500]);
  });

  it('leaves clockTime null without a race start time', () => {
    const timings = buildStationTimings(stations, table);
    expect(timings.every((t) => t.clockTime === null)).toBe(true);
  });

  it('treats an empty race start time as omitted', () => {
    expect(buildStationTimings(stations, table, '')).toHaveLength(3);
    expect(buildStationTimings(stations, table, '   ')[0].clockTime).toBeNull();
  });

  it('formats wall-clock arrival times', () => {
    const timings = buildStationTimings(stations, table, '09:00');
    expect(timings.map((t) => t.clockTime)).toEqual(['09:00', '09:25', '10:15']);
  });

  it('truncates seconds within the minute', () => {
    const timings = buildStationTimings([station('Aid', 1)], linearTable(1, 59), '09:00');
    expect(timings[0].clockTime).toBe('09:00');
  });

  it('pads single-digit hours', () => {
    const timings = buildStationTimings([station('Aid', 0)], table, '7:05');
    expect(timings[0].clockTime).toBe('07:05');
  });

  it('wraps past midnight', () => {
    const timings = buildStationTimings(stations, table, '23:30');
    expect(timings.map((t) => t.clockTime)).toEqual(['23:30', '23:55', '00:45']);
  });

  it('keeps the station object on the result', () => {
    const timings = buildStationTimings(stations, table);
    expect(timings[1].station).toBe(stations[1]);
  });

  it('clamps stations beyond the end of the table', () => {
    const timings = buildStationTimings([station('Aid', 99_000)], table);
    expect(timings[0].elapsedSeconds).toBe(6000);
  });

  it('returns zero elapsed time for an empty table', () => {
    const timings = buildStationTimings(stations, [], '09:00');
    expect(timings.map((t) => t.elapsedSeconds)).toEqual([0, 0, 0]);
    expect(timings.map((t) => t.clockTime)).toEqual(['09:00', '09:00', '09:00']);
  });

  it('throws on a malformed race start time', () => {
    expect(() => buildStationTimings(stations, table, '9-30')).toThrow(
      'Invalid race start time',
    );
    expect(() => buildStationTimings(stations, table, '0930')).toThrow(
      'Invalid race start time',
    );
    expect(() => buildStationTimings(stations, table, '09:5')).toThrow(
      'Invalid race start time',
    );
  });

  it('throws on an out-of-range race start time', () => {
    expect(() => buildStationTimings(stations, table, '24:00')).toThrow(
      'Invalid race start time',
    );
    expect(() => buildStationTimings(stations, table, '09:60')).toThrow(
      'Invalid race start time',
    );
  });
});

// ---------------------------------------------------------------------------
// buildRaceFuelSchedule
// ---------------------------------------------------------------------------

describe('buildRaceFuelSchedule', () => {
  // 21 km at 5:00/km = 6300 s, with the Helsinki drinking stations.
  const table = linearTable(21_000, 6300);
  const drinkStations = [
    station('Drinking Station 1', 4500),
    station('Drinking Station 2', 7400),
    station('Dexal Drinking Station', 10_900),
    station('Drinking Station 4', 14_500),
    station('Björn Borg Drinking Station', 18_100),
  ];
  const schedule = buildRaceFuelSchedule({
    stations: [station('Start / Finish', 0, 'startFinish'), ...drinkStations],
    timeTable: table,
    totalDistance: 21_000,
    targets: HALF_TARGETS,
  });

  it('emits one item per gel plus one per drink station', () => {
    expect(schedule).toHaveLength(8);
    expect(schedule.filter((i) => i.kind === 'gel')).toHaveLength(3);
    expect(schedule.filter((i) => i.kind === 'drink')).toHaveLength(5);
  });

  it('snaps every gel onto a nearby drink station', () => {
    const gels = schedule.filter((i) => i.kind === 'gel');
    expect(gels.map((g) => g.distance)).toEqual([4500, 10_900, 14_500]);
    expect(gels.map((g) => g.station?.name)).toEqual([
      'Drinking Station 1',
      'Dexal Drinking Station',
      'Drinking Station 4',
    ]);
  });

  it('never snaps a gel to a station that is not a drink station', () => {
    expect(
      schedule.every((i) => i.station === null || i.station.kind === 'drink'),
    ).toBe(true);
  });

  // Labels and details are message ids plus values rather than prose, so the
  // schedule renders in any language. Asserting on the id is also sturdier: the
  // wording can be reworded without breaking a behavioural test.
  it('labels gels 1-indexed in distance order', () => {
    expect(schedule.filter((i) => i.kind === 'gel').map((g) => g.label)).toEqual([
      { id: 'fuel.schedule.gelLabel', values: { index: 1, total: 3 } },
      { id: 'fuel.schedule.gelLabel', values: { index: 2, total: 3 } },
      { id: 'fuel.schedule.gelLabel', values: { index: 3, total: 3 } },
    ]);
  });

  it('describes a gel taken at a station, with the station and the carbs', () => {
    const gel = schedule.find((i) => i.kind === 'gel');
    expect(gel?.detail).toEqual({
      id: 'fuel.schedule.gelAtStation',
      values: { station: 'Drinking Station 1', grams: 25 },
    });
  });

  it('carries the per-serving carbs on gels only', () => {
    expect(schedule.filter((i) => i.kind === 'gel').every((g) => g.carbGrams === 25)).toBe(
      true,
    );
    expect(schedule.filter((i) => i.kind === 'drink').every((d) => d.carbGrams === 0)).toBe(
      true,
    );
  });

  it('derives fluid per drink station from the time since the previous one', () => {
    const drinks = schedule.filter((i) => i.kind === 'drink');
    // Gaps of 1350, 870, 1050, 1080 and 1080 s at 500 ml/h.
    expect(drinks.map((d) => d.fluidMl)).toEqual([188, 121, 146, 150, 150]);
  });

  it('derives sodium per drink station over the same gaps', () => {
    const drinks = schedule.filter((i) => i.kind === 'drink');
    expect(drinks.map((d) => d.sodiumMg)).toEqual([113, 73, 88, 90, 90]);
  });

  it('labels drinks 1-indexed and describes the amounts', () => {
    const drinks = schedule.filter((i) => i.kind === 'drink');
    expect(drinks[0].label).toEqual({
      id: 'fuel.schedule.drinkLabel',
      values: { index: 1, total: 5 },
    });
    expect(drinks[4].label).toEqual({
      id: 'fuel.schedule.drinkLabel',
      values: { index: 5, total: 5 },
    });
    expect(drinks[0].detail).toEqual({
      id: 'fuel.schedule.drinkWithSodium',
      values: { station: 'Drinking Station 1', ml: 188, sodium: 113 },
    });
  });

  it('omits the sodium clause entirely when there is no sodium to report', () => {
    const noSodium = buildRaceFuelSchedule({
      stations: drinkStations,
      timeTable: table,
      totalDistance: 21_000,
      targets: { ...HALF_TARGETS, sodiumMgPerHour: 0 },
    });
    const drink = noSodium.find((i) => i.kind === 'drink');
    // A trailing ", 0 mg sodium" would be noise, and a language need not put
    // the addition last, so it is a separate id rather than an optional clause.
    expect(drink?.detail.id).toBe('fuel.schedule.drink');
    expect(drink?.detail.values).not.toHaveProperty('sodium');
  });

  it('sorts by distance and puts a gel before the drink it goes with', () => {
    expect(schedule.map((i) => i.distance)).toEqual([
      4500, 4500, 7400, 10_900, 10_900, 14_500, 14_500, 18_100,
    ]);
    expect(schedule[0].kind).toBe('gel');
    expect(schedule[1].kind).toBe('drink');
  });

  it('stamps elapsed time from the time table', () => {
    expect(schedule[0].elapsedSeconds).toBe(1350);
    expect(schedule[schedule.length - 1].elapsedSeconds).toBe(5430);
  });

  it('gives every item a unique id', () => {
    expect(new Set(schedule.map((i) => i.id)).size).toBe(schedule.length);
  });

  it('leaves clockTime null without a race start time', () => {
    expect(schedule.every((i) => i.clockTime === null)).toBe(true);
  });

  it('stamps wall-clock times when a race start time is given', () => {
    const withClock = buildRaceFuelSchedule({
      stations: drinkStations,
      timeTable: table,
      totalDistance: 21_000,
      targets: HALF_TARGETS,
      raceStartTime: '09:00',
    });
    expect(withClock[0].clockTime).toBe('09:22');
    expect(withClock[withClock.length - 1].clockTime).toBe('10:30');
  });

  it('caps a single station at 250 ml however long the gap', () => {
    const capped = buildRaceFuelSchedule({
      stations: [station('Far Station', 18_000)],
      timeTable: table,
      totalDistance: 21_000,
      targets: { ...HALF_TARGETS, servingCount: 0, fluidMlPerHour: 900 },
    });
    // 18 km at 5:00/km is 5400 s, which would be 1350 ml uncapped.
    expect(capped).toHaveLength(1);
    expect(capped[0].fluidMl).toBe(250);
    expect(capped[0].sodiumMg).toBe(450);
  });

  it('falls back to evenly time-spaced gels when there are no stations', () => {
    const gelsOnly = buildRaceFuelSchedule({
      stations: [],
      timeTable: table,
      totalDistance: 21_000,
      targets: HALF_TARGETS,
    });

    expect(gelsOnly).toHaveLength(3);
    // Even thirds of 6300 s: 1575, 3150 and 4725 s.
    expect(gelsOnly.map((g) => g.elapsedSeconds)).toEqual([1575, 3150, 4725]);
    expect(gelsOnly.map((g) => Math.round(g.distance))).toEqual([5250, 10_500, 15_750]);
    expect(gelsOnly.every((g) => g.station === null)).toBe(true);
    expect(gelsOnly[0].detail).toEqual({
      id: 'fuel.schedule.gelCarried',
      values: { grams: 25 },
    });
  });

  it('emits only drink items when no servings are requested', () => {
    const drinksOnly = buildRaceFuelSchedule({
      stations: drinkStations,
      timeTable: table,
      totalDistance: 21_000,
      targets: { ...HALF_TARGETS, servingCount: 0 },
    });

    expect(drinksOnly).toHaveLength(5);
    expect(drinksOnly.every((i) => i.kind === 'drink')).toBe(true);
  });

  it('treats a negative serving count as zero', () => {
    const result = buildRaceFuelSchedule({
      stations: [],
      timeTable: table,
      totalDistance: 21_000,
      targets: { ...HALF_TARGETS, servingCount: -2 },
    });
    expect(result).toEqual([]);
  });

  it('returns [] for an empty time table', () => {
    expect(
      buildRaceFuelSchedule({
        stations: drinkStations,
        timeTable: [],
        totalDistance: 21_000,
        targets: HALF_TARGETS,
      }),
    ).toEqual([]);
  });

  it('returns [] for a time table with no elapsed time', () => {
    expect(
      buildRaceFuelSchedule({
        stations: drinkStations,
        timeTable: [{ distance: 0, cumulativeTime: 0 }],
        totalDistance: 21_000,
        targets: HALF_TARGETS,
      }),
    ).toEqual([]);
  });

  it('returns [] for a zero total distance', () => {
    expect(
      buildRaceFuelSchedule({
        stations: drinkStations,
        timeTable: table,
        totalDistance: 0,
        targets: HALF_TARGETS,
      }),
    ).toEqual([]);
  });

  it('keeps gels out of the first 15 minutes and the last 1.5 km', () => {
    const many = buildRaceFuelSchedule({
      stations: drinkStations,
      timeTable: table,
      totalDistance: 21_000,
      targets: { ...HALF_TARGETS, servingCount: 10 },
    });
    const gels = many.filter((i) => i.kind === 'gel');

    expect(gels).toHaveLength(10);
    expect(Math.min(...gels.map((g) => g.elapsedSeconds))).toBeGreaterThanOrEqual(900);
    expect(Math.max(...gels.map((g) => g.distance))).toBeLessThanOrEqual(19_500);
  });

  it('never snaps two gels to the same station', () => {
    // A 5 km stretch at 5:00/km, then 200 m of walking, then the rest.
    const stalled: TimeTableEntry[] = [
      { distance: 0, cumulativeTime: 0 },
      { distance: 5000, cumulativeTime: 1500 },
      { distance: 5200, cumulativeTime: 4500 },
      { distance: 10_000, cumulativeTime: 6000 },
    ];
    const result = buildRaceFuelSchedule({
      stations: [station('Cup A', 5000), station('Cup B', 5150)],
      timeTable: stalled,
      totalDistance: 10_000,
      targets: HALF_TARGETS,
    });
    const gels = result.filter((i) => i.kind === 'gel');

    expect(gels).toHaveLength(3);
    expect(gels.map((g) => g.station?.name ?? null)).toEqual(['Cup A', 'Cup B', null]);
    expect(gels.map((g) => g.distance)).toEqual([5000, 5150, 5200]);
    // Cup B is 2250 s after Cup A, so its fluid hits the 250 ml cap while its
    // sodium is not capped.
    const cupB = result.find((i) => i.kind === 'drink' && i.station?.name === 'Cup B');
    expect(cupB?.fluidMl).toBe(250);
    expect(cupB?.sodiumMg).toBe(188);
  });

  it('emits no gels at all when no legal gel window exists', () => {
    // A 3 km race at 5:00/km: the last 1.5 km is reached after only 450 s.
    const short = buildRaceFuelSchedule({
      stations: [station('Cup', 1000)],
      timeTable: linearTable(3000, 900),
      totalDistance: 3000,
      targets: HALF_TARGETS,
    });

    expect(short.filter((i) => i.kind === 'gel')).toHaveLength(0);
    expect(short).toHaveLength(1);
    expect(short[0].fluidMl).toBe(42);
  });

  it('still pours a drink at a station inside the final 1.5 km', () => {
    const result = buildRaceFuelSchedule({
      stations: [station('Last Cup', 20_500)],
      timeTable: table,
      totalDistance: 21_000,
      targets: HALF_TARGETS,
    });
    const lastCup = result.filter((i) => i.station?.name === 'Last Cup');

    expect(lastCup).toHaveLength(1);
    expect(lastCup[0].kind).toBe('drink');
  });
});

// ---------------------------------------------------------------------------
// end-to-end: the real GPX file fuelled at a 1:47 half-marathon pace
// ---------------------------------------------------------------------------

describe('buildRaceFuelSchedule (real GPX)', () => {
  const parsed = parseGpxFile(REAL_GPX);
  const stations = parseStationsFromWaypoints(parsed.waypoints, parsed.trackPoints);
  const totalDistance =
    parsed.trackPoints[parsed.trackPoints.length - 1].distanceFromStart;
  const totalKm = totalDistance / 1000;
  const timeTable = buildTimeTableFromPaces(generateDefaultPaces(totalKm, 5.0), totalKm);
  const schedule = buildRaceFuelSchedule({
    stations,
    timeTable,
    totalDistance,
    targets: { ...HALF_TARGETS, servingCount: 4 },
    raceStartTime: '09:00',
  });

  it('covers the whole route with the pace table', () => {
    expect(totalDistance).toBeCloseTo(21_417.9, 0);
    expect(timeTable[timeTable.length - 1].cumulativeTime).toBeCloseTo(6425.37, 1);
  });

  it('plans four gels and five drinks', () => {
    expect(schedule.filter((i) => i.kind === 'gel')).toHaveLength(4);
    expect(schedule.filter((i) => i.kind === 'drink')).toHaveLength(5);
  });

  it('snaps three gels to real drinking stations and carries the fourth', () => {
    const gels = schedule.filter((i) => i.kind === 'gel');
    expect(gels.map((g) => g.station?.name ?? null)).toEqual([
      'Drinking Station 1',
      'Drinking Station 2',
      null,
      'Björn Borg Drinking Station',
    ]);
    expect(gels.map((g) => Math.round(g.distance))).toEqual([4500, 7400, 12_851, 18_100]);
  });

  it('totals the requested carbs', () => {
    expect(schedule.reduce((sum, i) => sum + i.carbGrams, 0)).toBe(100);
  });

  it('gives every item a wall-clock time', () => {
    expect(schedule.every((i) => /^\d{2}:\d{2}$/.test(i.clockTime ?? ''))).toBe(true);
    expect(schedule[0].clockTime).toBe('09:22');
  });

  it('stays sorted by distance', () => {
    for (let i = 1; i < schedule.length; i++) {
      expect(schedule[i].distance).toBeGreaterThanOrEqual(schedule[i - 1].distance);
    }
  });
});
