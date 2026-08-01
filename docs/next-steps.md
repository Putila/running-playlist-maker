# Map UI fixes (done) and the BPM/cadence plan

Written 2026-08-01, part A completed the same day. Self-contained on purpose —
everything needed to execute part B is here, no re-investigation required.
Research evidence for part B lives in
[`bpm-cadence-plan.md`](bpm-cadence-plan.md).

**Part A is done** (2026-08-01). What follows is the record, including where the
original diagnosis was wrong. Part B is the remaining work.

---

# Part A — DONE, with one diagnosis corrected

## What the plan got wrong, and what the cause actually was

The plan blamed the missing fullscreen buttons on our z-index (500) losing to
Leaflet's marker pane (600). That collision is real, but it was **not** the
symptom the user hit. Regression tests written against that theory passed on the
unfixed code, which is what forced a second look.

The real cause is `viewport-fit=cover` in `index.html`. On a notched phone the
page paints under the status bar, and while `.map-panel-full` does carry
`padding-top: var(--safe-top)`, **an absolutely positioned child resolves its
offsets against the ancestor's padding box**, so that padding never moves it.
Measured in the browser with a 47px inset:

| Element | Top | Verdict |
| --- | --- | --- |
| `.map-panel-full` | 0 | correct |
| its `padding-top` | 47px | correct |
| `.map-panel-controls` | **8px** | inside the safe area |
| Close button | **8 → 42px** | fully under the status bar |
| Map-style button | 50px | 3px of clearance |

That is exactly the report: Close invisible, the style button all but invisible.
Both complaints were one bug, and it is *undetectable* by an in-page hit test —
the notch is not a DOM element, so nothing "covers" the button. The fix is
`.map-panel-full .map-panel-controls { top: calc(var(--safe-top) + var(--sp-2)) }`,
guarded by an e2e test that injects a `--safe-top` override and asserts every
control clears it. That test fails on the unfixed CSS; it was checked both ways.

`.map-panel-full` also gained `padding-bottom: var(--safe-bottom)` so Leaflet's
attribution — which the tile terms require to stay visible — clears the home bar.

## What shipped

- `.map-panel-controls` → `z-index: 1010` anyway. The Leaflet collision below is
  genuine and would have bitten eventually; it just wasn't this.
- `.linear-tooltip` 800 → 1200, same reasoning.
- `Sheet` now renders through `createPortal(..., document.body)`, and
  `.sheet-backdrop`/`.sheet` went to 2000/2001. The nested-sheet stacking trap
  described below is real, but note: **the sheet being invisible was never
  reproduced.** It opens correctly over a fullscreen map in a headless browser
  both before and after. This is hardening, not a confirmed fix.
- `src/utils/songColors.ts` — one palette, `colorForIndex`, `darkenColor`, with
  tests. The three duplicated copies are gone.
- `src/components/Map/SongStrip.tsx` — the strip is back under the map, and it
  doubles as the legend (tap a block, it names the song). It flags the uncovered
  tail where the playlist runs out.
- A `.route-song-hint` line when no playlist is loaded, so the feature is
  discoverable.
- `e2e/map-overlays.spec.ts` — 7 tests. The three songs-on-map tests and the
  notch test were all confirmed to fail before the fix.

**Confirmed: songs on the map were never lost.** The stubbed-Spotify e2e test
draws 12 coloured stretches on the real route. It looked broken because
`placements` is empty until a playlist is imported, and Spotify login was broken
until the redirect-URI fix earlier the same day.

## Reference: our z-index scale against Leaflet's

Worth keeping, because anything new drawn over a map has to fit into it.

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

Ours, after part A:

| Ours | z-index |
| --- | --- |
| `.topbar` | 20 |
| `.tabbar` | 30 |
| `.map-panel-full` | 950 |
| `.map-panel-controls` | 1010 |
| `.linear-tooltip` | 1200 |
| `.sheet-backdrop` | 2000 |
| `.sheet` | 2001 |

`.leaflet-container` is `position: relative` with **no** z-index, so it does not
create a stacking context — Leaflet's pane z-indexes compete directly with ours
inside `.map-panel`.

## Reference: two stacking traps that bite anything drawn over the map

Both are why `Sheet` portals to `document.body` rather than trusting a z-index:

1. In fullscreen, `.map-panel-full` is `position: fixed; z-index: 950`, which
   **creates a stacking context**. A nested overlay's own z-index is then
   resolved *inside* it, so no value can lift it above the panel while it stays
   nested. `.map-panel-controls` (z-index 1010) is itself a stacking context for
   the same reason, so anything inside it inherits the constraint.
2. `.map-panel` is `overflow: hidden`. A `position: fixed` child normally escapes
   that — its containing block is the viewport — **unless** an ancestor has a
   transform, which makes that ancestor the containing block instead. The
   `.screen-enter` keyframe on `main.screen` applies exactly such a transform for
   ~220 ms, so during a tab change a fixed overlay is clipped to the map panel.

And the trap that actually caused part A: **absolutely positioned children
resolve their offsets against the ancestor's padding box**, so `padding-top:
var(--safe-top)` on a container does nothing for an absolutely positioned child.
Safe-area insets have to be applied to the child as well.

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

# Remaining order

1. ~~Part A~~ — done 2026-08-01.
2. Part B phase 1 (cadence). Ships on its own.
3. Part B phase 2a (accuracy harness) — a genuine go/no-go gate.
4. Part B phases 2b–2e if 2a passes.

## One thing part A should change about how part B is verified

The z-index theory produced two regression tests that passed against the broken
code. The lesson generalises to phase 2a: a test that has never been seen to fail
is not evidence. Run every new guard against the unfixed state before trusting
it — and for the BPM harness specifically, check it can actually report a *miss*
before reading anything into a pass rate.
