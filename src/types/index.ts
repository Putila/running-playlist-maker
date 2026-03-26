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
