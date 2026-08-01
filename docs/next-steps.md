# Map UI fixes and BPM/cadence: what happened

Written 2026-08-01 as a work order; both parts were completed the same day, so
this is now the record rather than the plan. It keeps what was learned, including
the two places the original diagnosis was wrong, because both were only found by
testing the guard against the unfixed code. Background research for part B is in
[`bpm-cadence-plan.md`](bpm-cadence-plan.md).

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

# Part B — BPM and cadence: DONE, except the generator

Phases 1 and 2a-2e were built on 2026-08-01. What follows records the outcome,
the two places the plan was wrong, and the one piece deliberately not built.

## Phase 2a gate: PASS at 95%

19 of 20 tracks within ±2 BPM. Method: Deezer's own editorial `bpm` as ground
truth (sparse but accurate), detection from the 30-second preview as the thing
under test, run in a real browser through Playwright so it measured the actual
shipping stack.

```
truth  detected  err   match  decode  detect  track
  117    117.0  0.1    1x   157ms   47ms  Michael Jackson — Billie Jean
  174    174.0  0.3    1x    63ms   32ms  Sia — Unstoppable
  180     93.0  6.2     —    57ms   33ms  Alan Walker — Faded      <- the only miss
  136    136.0  0.0    1x    56ms   32ms  Darude — Sandstorm
  126    126.0  0.0    1x    57ms   43ms  David Guetta — Titanium
  116    117.0  0.9    1x    54ms   31ms  Nirvana — Smells Like Teen Spirit
  ... 20 tracks total
hit rate (±2 BPM, half/double allowed): 95%
negative control (truth + 17):          0%
median decode 57ms · median detect 33ms · p90 total 135ms
```

Two things make this a stronger result than the bare number:

- **Every hit matched at 1x.** The half/double allowance was never needed, so the
  detection is genuinely accurate rather than rescued by the tolerance.
- **The negative control scored 0%**, so the comparison can actually report a
  miss. This was the specific check the part A post-mortem asked for.

Caveats that stand: only 20 of 140 chart tracks had editorial BPM (~14%,
matching the earlier ~16% finding), and those skew steady and beat-driven, which
is the easy case. Timings are desktop Chromium, not a phone.

The harness was throwaway and is not committed. To rebuild it: a Playwright spec
that navigates to the dev server, then in page context walks Deezer chart ids
`[0, 132, 116, 113, 152, 85]` by JSONP, keeps tracks with `bpm > 0`, fetches each
preview, decodes it, and calls `guess()`.

## Where the plan was wrong

**Downsampling breaks detection outright.** The plan said to decode through an
`OfflineAudioContext` at 22 kHz mono "to keep it cheap". Doing that makes
`web-audio-beat-detector` fail on *every single track* with "the given
channelData does not contain any detectable beats" — its peak-picking assumes
full-rate audio. The first gate run scored 0% because of this, which looked like
the approach failing rather than the optimisation failing. Measured on one
preview: 123 BPM at 48 kHz, nothing at 22 kHz. `src/services/bpm.ts` carries a
comment saying not to reintroduce it.

**The speed budget was pessimistic.** The plan budgeted 0.5-2 s per track and
recommended lazy per-row loading. Actual cost is ~90 ms per track on desktop, so
even a 5x phone penalty stays under half a second.

**The real constraint is bandwidth, not time.** A preview is ~0.5 MB, so a
40-track playlist is ~19 MB. That, not CPU, is why analysis is behind an explicit
button with the cost named in the UI rather than running automatically.

## What shipped

- `src/utils/cadence.ts` — the model, with the plan's 24-cell contract table
  asserted directly. A watch reading supersedes the height estimate rather than
  layering on it, so the sheet asks for the pace the reading was taken at.
- `CadenceSettings` in the store (not `FuelSettings`: height does not enter any
  fuelling calculation, so a height field on the Fuel sheet would be a control
  that changes nothing on the screen it sits on).
- `CadenceCard` + `CadenceSettingsSheet` on the Pace tab, and a per-split "170
  spm" line that appears only when the plan varies.
- `src/services/bpm.ts` — ISRC → Deezer JSONP → published `bpm`, else measure the
  preview. localStorage cache: hits kept forever, misses expire after 7 days.
  In-flight de-duplication so two rows asking at once share one request.
- `isrc` on `Song`, populated from `external_ids.isrc` in both
  `fetchPlaylistTracks` and `searchTracks`. No extra requests.
- `useBpmAnalysis` — sequential queue, cancellable, seeded from cache on mount.
- `TempoCard`, `TempoBadge` and `songTempo.ts`. Each song is judged against the
  cadence target for the kilometre it actually plays at, which is the point: on a
  negative split the same track can be in sync early and wrong late.
- The detector is a dynamic import, so it lands in its own 26 kB gzipped chunk
  and a runner who never checks tempos never downloads it.

## What was NOT built, and why

**The "build me a playlist for this race" generator.** It needs tempos for a
large candidate pool, and every unknown track costs a 0.5 MB download plus a
decode. Generating a 40-song playlist from search results would mean tens of
megabytes and minutes of work before showing anything. That is a design problem
rather than an implementation one, and the honest fix is a different shape:
either seed from tracks whose tempo is already cached, or let the runner pick
candidate playlists to scan rather than searching blind. Worth designing
properly rather than shipping something that hangs.

**Live BPM-filtered search** is not feasible for the same reason — filtering 10
results per keystroke would be ~5 MB a search. What shipped instead is a "Check
tempo" button on the results list plus an "In sync only" toggle once they are
known, which gets the useful half without the download surprise.

## Caveats that live in the code

- JSONP executes whatever Deezer returns as script. Acceptable among friends; the
  one real argument for a proxy later.
- Deezer's API terms were not reviewed. Using their catalogue as a BPM oracle for
  a non-Deezer app is probably not what they envisage. Read them before this goes
  public.
- Only the ISRC leaves Spotify, and an ISRC is an industry identifier rather than
  Spotify's data, so the Developer Terms' no-caching rule is intact.

---

# What is left

1. ~~Part A~~ — done 2026-08-01.
2. ~~Part B phases 1 and 2a-2e~~ — done 2026-08-01.
3. The playlist generator, if it is wanted, on a design that does not require
   downloading a preview for every candidate. See "What was NOT built" above.
4. Verify the cadence height coefficient against the literature. It is a rule of
   thumb, currently labelled as an estimate in the UI, and the watch-calibration
   path exists precisely because it is the weakest number in the model.

## The habit that caught both of this session's real bugs

Twice now a test written against a plausible theory passed on the broken code:
the z-index regression tests in part A, and the first BPM gate run, which scored
0% for a reason that had nothing to do with detection accuracy. Both were only
caught by checking the guard against the unfixed state first. A test that has
never been seen to fail is not evidence.
