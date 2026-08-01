# Work order: map UI fixes, then BPM/cadence

Written 2026-08-01. Self-contained on purpose — everything needed to execute is
here, no re-investigation required. Research evidence for part B lives in
[`bpm-cadence-plan.md`](bpm-cadence-plan.md).

Starting state: `master` at "Replace the BPM plan's speculation with verified
findings". 495 unit tests, 36 e2e tests, tsc clean, deployed and working.

Do part A first. It is small, user-visible, and already diagnosed.

---

# Part A — three reported map bugs

All three were reproduced/diagnosed on 2026-08-01. Root causes below are
confirmed by reading the code, not guesses.

## The systemic cause: our z-index scale collides with Leaflet's

Leaflet sets these internally (from `leaflet.css`), and they are **not**
negotiable:

| Leaflet layer | z-index |
| --- | --- |
| `.leaflet-tile-pane` | 200 |
| `.leaflet-overlay-pane` (our route polylines) | 400 |
| `.leaflet-shadow-pane` | 500 |
| `.leaflet-marker-pane` (km bubbles, station pins) | 600 |
| `.leaflet-tooltip-pane` | 650 |
| `.leaflet-popup-pane` | 700 |
| `.leaflet-control` | 800 |
| `.leaflet-top`, `.leaflet-bottom` | **1000** |

Ours, currently:

| Ours | z-index | file |
| --- | --- | --- |
| `.topbar` | 20 | `src/App.css` |
| `.tabbar` | 30 | `src/App.css` |
| `.map-panel-controls` | **500** | `src/App.css:205` |
| `.linear-tooltip` | 800 | `src/App.css:407` |
| `.sheet-backdrop` | 900 | `src/index.css:739` |
| `.sheet` | 901 | `src/index.css:749` |
| `.map-panel-full` | 950 | `src/App.css:194` |

`.leaflet-container` is `position: relative` with **no** z-index, so it does not
create a stacking context — Leaflet's pane z-indexes compete directly with ours
inside `.map-panel`.

### Fix 1 — map overlay buttons hidden behind map pins

**Symptom (reported):** in fullscreen, the "Close" button does not show. The
map-style button also goes missing.

**Cause:** `.map-panel-controls` is `z-index: 500`, which loses to the marker
pane (600), tooltip pane (650) and popup pane (700). Any km bubble or station pin
near the top-right corner paints over the buttons. Inline the map is small and
the corner often happens to be empty, which is why it looked fine in
screenshots; fullscreen fills the screen with pins and the corner is reliably
covered.

**Fix:** in `src/App.css`, raise `.map-panel-controls` to `z-index: 1010` — above
every Leaflet layer including the `.leaflet-top/.leaflet-bottom` corners at 1000.
`.route-map-close` in `src/components/Screens/RouteScreen.css:142` already has the
right surface/shadow treatment and needs no change.

### Fix 2 — the map-style sheet never appears

**Symptom (reported):** tapping the layers button does nothing visible.

**Cause:** two compounding problems.
1. `MapLayerControl` renders its `<Sheet>` as a DOM child of `.map-panel`. In
   fullscreen that ancestor is `position: fixed; z-index: 950`, which **creates a
   stacking context**. The sheet's own `z-index: 901` is then interpreted inside
   that context, so it can never paint above the map — no z-index value would fix
   it while it stays nested.
2. `.map-panel` is `overflow: hidden`. A `position: fixed` child normally escapes
   that, but the `.screen-enter` keyframe animation on `main.screen` applies a
   `transform`, and a transformed ancestor becomes the containing block for fixed
   descendants. During those ~220 ms the sheet would be clipped to the map panel.

**Fix:** render `Sheet` through a **portal to `document.body`** in
`src/components/ui/Sheet.tsx`:

```tsx
import { createPortal } from 'react-dom';
// ...
if (!open) return null;
return createPortal(
  <>
    <div className="sheet-backdrop" onClick={onClose} />
    <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
      {/* unchanged */}
    </div>
  </>,
  document.body,
);
```

Then in `src/index.css` raise `.sheet-backdrop` to `2000` and `.sheet` to `2001`
so a sheet always outranks the fullscreen map. This fixes every sheet at once
(race setup, fuel settings, sweat test, split editor), not just this one — they
are all currently nested inside screens.

Also raise `.linear-tooltip` (`src/App.css:407`) from 800 to 1200: it is a
fixed-position tooltip over the linear view and has the same class of problem.

**Guard against regressions:** add an e2e test that opens the map-style sheet
*while fullscreen* and asserts the sheet is visible, plus one that asserts the
Close button is visible and clickable in fullscreen. Both would have caught this.

### Fix 3 — "we lost the songs on the map"

**Status: the feature is still wired.** `RouteScreen.tsx:375` passes
`songPlacements={placements.length > 0 ? placements : undefined}` to `RouteMap`,
and `RouteMap` draws one coloured polyline per song using an explicit
`color: SONG_COLORS[i]` (so it is not affected by the className/`setStyle` bug
that broke the base line). `placements` is empty until a playlist is imported,
and **Spotify login was broken until the redirect-URI fix on 2026-08-01** — so
there was never a playlist to colour. Re-check with a working login first.

Three real gaps remain, and they are why it feels missing:

1. **No legend.** Coloured segments appear with nothing explaining them.
2. **The under-map song strip is gone.** The old `Timeline` component showed song
   blocks along the route beneath the map; it was deleted as unreferenced during
   the redesign. `LinearRouteView` still has one, but only in the "Linear" view.
3. **`SONG_COLORS` is duplicated** in `src/components/Map/RouteMap.tsx` and
   `src/components/Map/LinearRouteView.tsx`. A legend is meaningless unless the
   strip and the map agree, so this must be centralised first.

**Fix, in order:**

1. Create `src/utils/songColors.ts` exporting the palette and a
   `colorForIndex(i: number): string` helper. Import it in `RouteMap.tsx` and
   `LinearRouteView.tsx`, deleting both local copies.
2. Create `src/components/Map/SongStrip.tsx` (+ `SongStrip.css`): a horizontal
   distance-proportional bar of song blocks with km ticks underneath, taking
   `placements`, `totalDistance` and an optional `onSelect`. This is the old
   `Timeline` rebuilt with tokens and a 44px-tall touch target. Recover the
   original from git if useful: `git show 3e977ba:src/components/Timeline/Timeline.tsx`.
3. Render `<SongStrip>` in `RouteScreen` directly under the map panel whenever
   `placements.length > 0`, in the `map` and `routeOnly` views (the `linear` view
   already shows songs).
4. When `placements.length === 0` and a route is loaded, show a one-line
   `.card-note` under the map: "Import a playlist on the Music tab to colour the
   route by song." That makes the feature discoverable instead of invisible.

**Verification:** the songs-on-map claim must be *proven*, not assumed. Add a
Playwright test that stubs Spotify so no real account is needed:

```ts
await page.route('**/api.spotify.com/v1/me/playlists*', route =>
  route.fulfill({ json: { items: [/* one playlist */], next: null } }));
await page.route('**/api.spotify.com/v1/playlists/*/tracks*', route =>
  route.fulfill({ json: { items: [/* ~12 tracks */], next: null } }));
```
plus seeding `sessionStorage.spotify_access_token` / `localStorage
.spotify_refresh_token` / `localStorage.spotify_token_expires_at` via
`addInitScript` (exact keys are in `src/utils/spotify.ts` `STORAGE_KEYS`; note the
expiry key is `spotify_token_expires_at`). Then assert
`.leaflet-overlay-pane path` count > 2 and that the strip renders.

## Part A verification

```bash
npx tsc --noEmit -p tsconfig.app.json
npm run test
npm run test:e2e
npm run build && firebase deploy --only hosting
```
Then re-shoot the Route tab at 390x844 in both colour schemes and check the
fullscreen close button, the style sheet, and the song colours by eye.

---

# Part B — BPM and cadence

Phase 1 has no dependencies and is worth shipping alone. Phase 2 is the
prototype. Do not start phase 2 until phase 1 is merged.

## Verified facts these plans rest on (2026-08-01)

- Spotify `GET /v1/audio-features/{id}` → **403** for this app. Deprecated
  2024-11-27; access retained only by apps with a quota extension from before
  that date. The docs page still shows the `tempo` field, so it misleads.
- Spotify `GET /v1/tracks/{id}` is **not** deprecated and returns
  `external_ids.isrc`. The playlist-items and search responses embed full track
  objects, so **the ISRC is already in data we fetch** — no extra requests.
- `https://api.deezer.com/track/isrc:{ISRC}?output=jsonp&callback=cb` works from
  the browser (JSONP; the plain endpoint sends no `Access-Control-Allow-Origin`).
- Deezer `bpm` is populated for only ~16% of tracks (8 of 49 sampled) but is
  accurate when present.
- Deezer `preview` (30 s MP3) exists for ~100% of tracks, the CDN sends
  `Access-Control-Allow-Origin: *`, and it decodes in-page via
  `AudioContext.decodeAudioData` (verified: 30.0 s at 48 kHz).
- **Net: no backend, no API key, no cost.**

## Phase 1 — cadence targets (no network)

**`src/utils/cadence.ts`** — pure, unit-tested. Name every identifier
`stepsPerMinute`, never `cadence`, so the step-vs-stride factor-of-two can't be
confused.

```ts
export const REFERENCE_HEIGHT_CM = 175;
const BASE_SPM = 131;              // intercept of the speed fit
const SPM_PER_MS = 13;             // steps/min gained per m/s
const SPM_PER_CM = 0.35;           // lost per cm of height above the reference
const MIN_SPM = 150, MAX_SPM = 200;

export interface CadenceTarget {
  stepsPerMinute: number;
  /** 1:1 window — one beat per footfall. */
  bpmRange: [number, number];
  /** 2:1 window — one beat per two footfalls, where most music sits. */
  halfTimeBpmRange: [number, number];
}

export function stepsPerMinuteFor(paceMinPerKm: number, heightCm: number): number
export function cadenceTargetFor(paceMinPerKm: number, heightCm: number): CadenceTarget
/** Which ratio, if any, a track's BPM satisfies. */
export function classifyBpm(bpm: number, target: CadenceTarget):
  { inSync: boolean; ratio: '1:1' | '2:1' | null; deltaBpm: number }
/** Re-fit the intercept from a watch reading; beats the height model outright. */
export function calibrateFromMeasurement(
  measuredStepsPerMinute: number, atPaceMinPerKm: number,
): { baseSpm: number }
```

Formula: `speedMs = 1000 / (paceMinPerKm * 60)`;
`spm = BASE_SPM + SPM_PER_MS * speedMs - SPM_PER_CM * (heightCm - 175)`, clamped.
1:1 window is `spm ± 4`; half-time is `spm / 2 ± 2`.

Tests must assert this table (steps/min), which is the model's contract:

| Pace | 165 cm | 175 cm | 185 cm | 195 cm |
| --- | --- | --- | --- | --- |
| 6:30 /km | 168 | 164 | 161 | 157 |
| 6:00 /km | 171 | 167 | 164 | 160 |
| 5:30 /km | 174 | 170 | 167 | 163 |
| 5:00 /km | 178 | 174 | 171 | 167 |
| 4:30 /km | 183 | 179 | 176 | 172 |
| 4:00 /km | 189 | 185 | 182 | 178 |

Plus: clamping at 150 cm and 210 cm, `classifyBpm` at both window edges, and a
zero/negative pace not producing `Infinity`.

**Wiring:**
- Add `heightCm: number` (default 178) and `measuredStepsPerMinute: number | null`
  to `FuelSettings` in `src/types/index.ts` — it is already the persisted
  athlete-profile object, and `usePersistentState` merges new keys onto the
  default, so existing stored settings keep working.
- Add a height `NumberField` (140–210) to
  `src/components/Fuel/FuelSettingsSheet.tsx`.
- On the Pace tab, show target cadence and both BPM windows for the current
  average pace. Because paces vary per km, also surface it per split in
  `SplitsList` (a small "174 spm" on each row).
- Copy must be honest: tempo-matched music mainly lowers *perceived* exertion;
  the evidence for a direct performance gain is weak. The height coefficient is a
  rule of thumb — label it an estimate and point at the watch-calibration input.

## Phase 2 — BPM prototype

**Prototype before integrating.** The open question is not whether the pipeline
works (verified) but whether beat detection on 30 s of compressed audio is
accurate enough, and whether it is fast enough on a phone.

**Step 2a — throwaway accuracy harness.** A scratch script (not committed) over
~15 tracks whose true BPM you know, comparing detected BPM against truth. Accept
the approach only if it lands within ±2 BPM on ≥80% of them, allowing for
half/double-tempo ambiguity (a detector reporting 87 for a 174 spm track is
*correct*, just in the other ratio — fold that into the comparison rather than
counting it as a miss). If it fails, fall back to Deezer's 16% plus manual entry
and say so in the UI.

`npm i web-audio-beat-detector` (add only after 2a passes).

**Step 2b — `src/services/bpm.ts`**

```ts
export interface BpmResult { bpm: number; source: 'deezer' | 'analysis' | 'manual' }
export async function lookupBpmByIsrc(isrc: string): Promise<BpmResult | null>
```
- `deezerJsonp(url)` helper: inject a `<script>` with a unique global callback,
  resolve on call, reject on error, **always** clear a timeout and delete the
  global. Guard against a callback name collision.
- Fast path: use Deezer's `bpm` when `> 0`.
- Slow path: `fetch(preview)` → `decodeAudioData` → `guess()` from
  `web-audio-beat-detector`. Decode through an `OfflineAudioContext` at 22 kHz
  mono to keep it cheap.
- Cache every result in `localStorage` keyed by ISRC, including negative results
  (with a short TTL) so a track with no Deezer match is not retried on every
  render. BPM never changes, so successful entries never expire.
- Run **lazily, one visible row at a time** — never the whole playlist at once.
  Budget 0.5–2 s per track on a phone.

**Step 2c — capture the ISRC.** Add `isrc?: string` to `Song` in
`src/types/index.ts` and populate it from `item.track.external_ids?.isrc` in
`fetchPlaylistTracks` and `searchTracks` in `src/utils/spotify.ts`. Update the
existing `spotify.test.ts` fixtures. No new network calls.

**Step 2d — UI.** Per-song badge in `SongList` and in the Plan timeline: "in
sync", or "18 BPM slow at km 18", comparing each song's BPM against the cadence
target for the kilometre that song actually lands on (the store already knows the
mapping via `placements`). Colour with existing tokens. Show a neutral "BPM
unknown" state — do not imply a mismatch when there is simply no data.

**Step 2e — BPM-filtered search / generator.** Only after 2d is real. Filter
Spotify search results to the acceptable window for a chosen kilometre; then a
"build a playlist for this race" pass that walks the pace plan.

## Caveats to keep in the code, not just the doc

- **JSONP executes whatever the host returns as script.** Acceptable for Deezer
  among five friends; the one real reason to add a proxy later. Note it in
  `bpm.ts`.
- **Deezer's API Terms** were not reviewed. Using their catalogue purely as a BPM
  oracle for a non-Deezer app is probably not what the terms envisage. Fine
  privately; read them before anything public.
- Nothing here caches Spotify content — only the ISRC leaves Spotify, and an ISRC
  is an industry identifier, so the Developer Terms' no-caching rule is intact.

---

# Suggested order

1. Part A fix 1 + fix 2 (z-index and the Sheet portal). Small, high value.
2. Part A fix 3 (song colours: centralise palette, strip, legend, hint) with the
   stubbed-Spotify e2e test.
3. Deploy, verify by eye on a phone.
4. Part B phase 1 (cadence). Ships on its own.
5. Part B phase 2a (accuracy harness) — a genuine go/no-go gate.
6. Part B phases 2b–2e if 2a passes.
