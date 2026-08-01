export interface TrackPoint {
  lat: number;
  lon: number;
  elevation: number;
  distanceFromStart: number; // meters
}

export interface KilometerSegment {
  kmIndex: number;
  startDistance: number; // meters
  endDistance: number; // meters
  points: TrackPoint[];
}

export interface PaceEntry {
  kmIndex: number;
  paceMinPerKm: number; // minutes per km as a decimal (e.g. 5.5 = 5:30)
}

export interface Song {
  id: string;
  name: string;
  artist: string;
  albumArt: string; // url
  durationMs: number;
  uri: string; // e.g. "spotify:track:abc123"
  /**
   * International Standard Recording Code, when Spotify supplies one.
   *
   * The join key to other music databases, and the only way this app can get a
   * tempo now that Spotify's audio-features endpoint is closed. It arrives
   * embedded in the track objects already being fetched, so it costs no extra
   * requests.
   */
  isrc?: string;
}

export interface SongPlacement {
  song: Song;
  startDistance: number; // meters
  endDistance: number; // meters
  startTime: number; // seconds from race start
  endTime: number; // seconds from race start
}

export interface RacePlan {
  segments: KilometerSegment[];
  paces: PaceEntry[];
  songs: Song[];
  placements: SongPlacement[];
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  imageUrl: string;
  trackCount: number;
  snapshotId: string;
}

export type MapViewMode = 'map' | 'routeOnly' | 'linear';

/** Bottom-tab destinations. */
export type TabId = 'route' | 'pace' | 'music' | 'fuel' | 'plan';

/** The race being planned. Persisted between visits. */
export interface RaceSetup {
  raceName: string;
  raceDateIso: string; // YYYY-MM-DD
  raceStartTime: string; // HH:MM, 24-hour
  targetTimeSeconds: number;
  strategyId: string;
}

/** Athlete and weather inputs behind the fuelling and hydration plans. */
export interface FuelSettings {
  weightKg: number;
  temperatureC: number;
  humidityPct: number;
  /** Measured sweat rate in L/h, or null to fall back on the estimate. */
  sweatRateLPerH: number | null;
  sweatSodiumMgPerL: number;
  carbGramsPerServing: number;
}

/**
 * Inputs behind the cadence and music-tempo targets.
 *
 * Kept separate from FuelSettings even though both describe the athlete: height
 * does not enter any fuelling calculation, so putting it on the Fuel sheet would
 * be a control that changes nothing on the screen it sits on.
 */
export interface CadenceSettings {
  heightCm: number;
  /** A reading off a running watch, or null to use the height estimate. */
  measuredStepsPerMinute: number | null;
  /** The pace that reading was taken at, in minutes per km. */
  measuredAtPaceMinPerKm: number;
}

export type GoalEventType = '5k' | '10k' | 'half_marathon' | 'marathon';

export interface CoachInput {
  eventType: GoalEventType;
  goalDate: string; // YYYY-MM-DD
  targetTime: string; // H:MM:SS or H:MM
  weeklyMileageKm: number;
  longRunKm: number;
  easyPace: string; // M:SS
}

export interface TrainingWeek {
  weekIndex: number;
  weekStart: string; // YYYY-MM-DD
  weekEnd: string; // YYYY-MM-DD
  totalKm: number;
  longRunKm: number;
  focus: string;
  keyWorkout: string;
}

export interface TrainingPlan {
  eventType: GoalEventType;
  goalDate: string;
  targetTimeSeconds: number;
  targetPaceMinPerKm: number;
  easyPaceMinPerKm: number;
  totalWeeks: number;
  peakWeeklyKm: number;
  peakLongRunKm: number;
  weeks: TrainingWeek[];
}
