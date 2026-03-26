# Implementation Plan

## Tech Stack

- **Frontend**: React + TypeScript, built with Vite
- **Maps**: Leaflet with OpenStreetMap tiles (free, no API key needed)
- **GPX Parsing**: `gpxparser` library (client-side)
- **Spotify**: Spotify Web API with Authorization Code + PKCE flow (no backend needed)
- **Styling**: CSS Modules or Tailwind CSS
- **Hosting**: Firebase Hosting or GitHub Pages (both serve static builds)
- **Local dev**: `npm run dev` (Vite dev server)

## Why This Stack

- **Vite + React**: Fast dev server, works locally with `npm run dev`, produces a static build (`npm run build`) deployable to Firebase or GitHub Pages with zero config
- **PKCE OAuth**: Spotify supports this client-side flow, so no backend/Cloud Functions needed. The entire app is a static SPA
- **Leaflet**: Free and open source, unlike Google Maps or Mapbox which require API keys and billing

## Architecture

```
src/
  components/
    Map/              — Route display, song markers on map
    Playlist/         — Spotify playlist browser and song list
    PaceEditor/       — Per-km pace input table
    Timeline/         — Song-to-route timeline visualization
    SpotifyAuth/      — Login button, auth state
  hooks/
    useSpotifyAuth.ts — PKCE flow, token management
    useGpxParser.ts   — Parse GPX file, extract track + waypoints
    usePlaylist.ts    — Fetch playlist tracks from Spotify API
    useRacePlan.ts    — Core logic: map songs to route segments based on pace
  utils/
    gpx.ts            — GPX parsing helpers, distance calculations
    geo.ts            — Haversine distance, interpolation along track
    pace.ts           — Pace/time/distance conversions
    spotify.ts        — Spotify API wrapper (playlists, tracks)
  types/
    index.ts          — Shared types (Track, Song, RaceSegment, etc.)
  App.tsx
  main.tsx
public/
  examplemaps/        — Sample GPX files
```

### Core Data Flow

1. **GPX → TrackPoints[]**: Parse GPX into array of {lat, lon, elevation, distanceFromStart}
2. **TrackPoints[] → KilometerSegments[]**: Split track into per-km segments
3. **User sets pace per km** → compute cumulative time at each point
4. **Playlist songs** (with durations from Spotify API) → lay out sequentially by time
5. **Song placement on map**: Each song maps to a start/end point on the route based on when it plays
6. **User adjustments**: Drag songs to reorder, adjust per-km pace, lock songs to specific locations

## Implementation Phases

### Phase 1: Project Setup + Route Display
- Initialize Vite + React + TypeScript project
- GPX file upload (drag-and-drop + file picker)
- Parse GPX and display route on Leaflet map
- Show elevation profile
- Show waypoints (drinking stations, cheering points) from GPX
- Calculate and display total route distance

### Phase 2: Pace Input
- Per-kilometer pace input table
- Default pace with ability to customize each km
- Calculate total estimated race time
- Show km markers on the map

### Phase 3: Spotify Integration
- Spotify OAuth login with PKCE (no backend)
- Browse user's playlists
- Import a playlist (fetch track names, artists, durations)
- Display imported playlist with song durations

### Phase 4: Song-to-Route Mapping
- Core algorithm: given pace per km and song durations, compute which song plays where
- Display song markers/segments on the map (colored route segments per song)
- Show song info on hover/click of map segments
- Timeline view alongside the map showing songs vs. distance

### Phase 5: Interactive Adjustments
- Drag-and-drop to reorder songs in the playlist
- Lock a song to a specific km/location (e.g., "play this song at km 20")
- Auto-fill remaining songs around locked ones
- Visual feedback: highlight which part of the route changes when adjusting

### Phase 6: Deployment + Polish
- Firebase Hosting config (`firebase.json`) OR GitHub Pages config (GitHub Actions workflow)
- Responsive design for mobile
- Loading states, error handling
- PWA support (optional, for offline use on race day)

## Spotify API Details

- **Auth**: Authorization Code with PKCE (`response_type=code`, `code_challenge_method=S256`)
- **Scopes needed**: `playlist-read-private`, `playlist-read-collaborative`
- **Endpoints used**:
  - `GET /v1/me/playlists` — list user's playlists
  - `GET /v1/playlists/{id}/tracks` — get tracks with durations
- **Redirect URI**: `http://localhost:5173/callback` (dev), production URL for deployed version
- **App registration**: Requires a Spotify Developer app at https://developer.spotify.com/dashboard

## Key Algorithms

### Distance Along Track
- Use Haversine formula between consecutive trackpoints
- Build cumulative distance array for quick lookup

### Song Placement
```
For each km segment:
  time_in_segment = segment_distance / pace_for_this_km

Cumulative time at each point → map song start/end times to route positions
```

### Locked Song Constraint Solving
- Locked songs define fixed time anchors on the route
- Fill songs before/after locks, adjusting order to fit
- If songs don't fit between locks, warn the user
