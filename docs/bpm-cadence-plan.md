# Plan: match song BPM to running cadence

Status: **built 2026-08-01**, except the playlist generator. See
[`next-steps.md`](next-steps.md) for what shipped, the 95% accuracy gate result,
and the two places this plan turned out to be wrong. This file is kept for the
research evidence behind it.

One correction that matters if you read the advice below: **do not decode at a
reduced sample rate.** The suggestion further down to use "an OfflineAudioContext
at 22 kHz" makes the beat detector fail on every single track. Full rate only.

**Verified conclusion: this is buildable with no backend, no API key and no cost.**
Details and evidence in part 0. Everything below the "verified" markers was
tested against the live APIs from the deployed origin, not assumed.

The idea: the app already knows which song plays at which kilometre and at what
pace. If it also knew each song's BPM, it could tell you which songs in your
playlist fight your cadence, and help you build one that does not.

Three parts, in dependency order:

1. A cadence model — pace + height → target steps per minute → target BPM range.
   No external data needed.
2. A BPM source for Spotify tracks. Spotify's own is gone; the working route is
   Spotify ISRC → Deezer → 30-second preview → client-side beat detection.
   No backend.
3. A BPM-filtered playlist builder. Depends on 2.

---

## 0. Where BPM comes from — VERIFIED 2026-08-01

### Spotify will not give it to us

`GET /v1/audio-features/{id}` (the endpoint that returned `tempo`) was
**deprecated on 27 November 2024**, along with `audio-analysis`,
`recommendations`, related-artists, featured-playlists and the 30-second
`preview_url`. **Only apps that already had a quota extension granted or pending
before that date kept access; everything created after gets `403`.**

mara-helper's Spotify app was created in 2026, so it is on the wrong side of that
line. The reference page still shows the `tempo` field and an example value of
`118.211` — the documentation was left in place, only access was withdrawn — so
reading the docs alone is misleading. There is still no official replacement.

If you want to confirm it against your own app rather than take my word for it:

```bash
curl -i -H "Authorization: Bearer $TOKEN" \
  https://api.spotify.com/v1/audio-features/11dFghVXANMlKmJXsNCbNl
```

with a token from dev tools → Application → Session storage →
`spotify_access_token`. Expect `403`.

### What Spotify *does* still give us: the ISRC

`GET /v1/tracks/{id}` is **not** deprecated and still returns
`external_ids.isrc` — the International Standard Recording Code. That is the
industry-standard join key to every other music database, and it is what makes
the rest of this work.

### The chain that works

Tested end to end from `https://mara-helper.web.app` in a real browser:

| Step | Result |
| --- | --- |
| Spotify track → `external_ids.isrc` | works, endpoint not deprecated |
| ISRC → Deezer track, **via JSONP** (`?output=jsonp&callback=`) | works, 3/3 ISRCs matched |
| Deezer `bpm` field | **only ~16% populated** (8 of 49 chart tracks) |
| Deezer `preview` field (30 s MP3) | **100%** — 49 of 49 |
| Preview audio CORS | `access-control-allow-origin: *` |
| `fetch` + Web Audio `decodeAudioData` on a preview | works — 30.0 s decoded at 48 kHz |

Two findings changed the plan:

1. **Deezer's own BPM is far too sparse to build on** — 16% coverage on a
   realistic sample. Where it *is* present it is accurate (`bury a friend`
   119.84, `Shape of You` 95.93, both correct), so use it when available, but it
   cannot be the primary source.
2. **The 30-second preview is the primary source.** Every track has one, the CDN
   sends `Access-Control-Allow-Origin: *`, and the audio decodes in the browser.
   So BPM can be *measured* client-side with beat detection, at ~100% coverage.

### No backend needed

`api.deezer.com` sends no `Access-Control-Allow-Origin`, so a plain `fetch` from
the page fails — which is what made a proxy look unavoidable. But Deezer still
supports **JSONP** (`?output=jsonp&callback=name`), which loads through a
`<script>` tag and sidesteps CORS entirely. Verified working. Combined with the
CORS-open preview CDN, the whole feature runs in the browser:

```
Spotify track  --ISRC-->  Deezer JSONP  -->  bpm (if set)  -->  done
                                        \->  preview URL   -->  fetch (CORS ok)
                                                            -->  decodeAudioData
                                                            -->  beat detect  -->  BPM
```

- **Cost: nothing.** No proxy, no Worker, no Firebase Blaze plan, no API key.
- Cache the result in `localStorage` keyed by ISRC. BPM never changes, and
  decoding 30 s of audio is the expensive step — do it once per track, ever.
- Beat detection: `web-audio-beat-detector` is the obvious off-the-shelf choice.
  ~~Decode at a reduced sample rate (an `OfflineAudioContext` at 22 kHz is plenty)
  and analyse mono to keep it fast.~~ **Wrong — measured 2026-08-01.** At 22 kHz
  the detector reports "no detectable beats" for every track; the same preview
  gives 123 BPM at 48 kHz. Decode at full rate.
  ~~Budget ~0.5–2 s per track on a phone.~~ Actual cost is ~90 ms per track on
  desktop (57 ms decode + 33 ms detect). The real constraint is bandwidth: each
  preview is ~0.5 MB, so a 40-track playlist is ~19 MB, which is why analysis is
  behind an explicit button rather than lazy per row.

### Caveats to settle before this ships beyond your friends

- **JSONP executes whatever the server returns as script.** From Deezer that is
  fine in practice, but it is a real trust assumption, and it is the one
  architectural reason you might still prefer a proxy later.
- **Deezer's API Terms of Use** should be read before this goes public. Using
  their catalogue purely as a BPM oracle for a non-Deezer app is at best not what
  the terms envisage. For a private app with five users the risk is negligible;
  for anything public, check.
- Nothing here caches or redistributes Spotify content — only the ISRC leaves
  Spotify, and an ISRC is an industry identifier, not Spotify's data. That keeps
  the Developer Terms' no-caching rule satisfied.

## 1. The cadence model

This part needs nothing external, and a target cadence per kilometre is useful on
its own even before any song has a BPM attached.

### Step frequency, not stride frequency

Music BPM must be matched against **step frequency** — every footfall, both legs,
typically 150–190 steps/min. *Stride* frequency counts one leg only and is half
that. Getting this backwards would make the whole feature useless, so the module
should name the unit in every identifier: `stepsPerMinute`, never `cadence`.

### Pace → cadence

Cadence rises with speed. A linear fit through recreational-runner anchor values
(~167 spm at 6:00/km, ~174 at 5:00/km, ~185 at 4:00/km) gives, for a 175 cm
reference runner:

```
speedMs        = 1000 / (paceMinPerKm * 60)
stepsPerMinute = 131 + 13 * speedMs
```

### Height correction

Taller runners have longer legs, take longer steps, and turn over more slowly at
the same speed. A correction of **0.35 spm per cm** away from a 175 cm reference
matches the usual rule of thumb (~1.75 spm per 5 cm):

```
stepsPerMinute -= 0.35 * (heightCm - 175)
```

Clamp the result to `[150, 200]` so extreme heights cannot produce nonsense.

Worked examples (steps per minute):

| Pace | 165 cm | 175 cm | 185 cm | 195 cm |
| --- | --- | --- | --- | --- |
| 6:30 /km | 168 | 164 | 161 | 157 |
| 6:00 /km | 171 | 167 | 164 | 160 |
| 5:30 /km | 174 | 170 | 167 | 163 |
| 5:00 /km | 178 | 174 | 171 | 167 |
| 4:30 /km | 183 | 179 | 176 | 172 |
| 4:00 /km | 189 | 185 | 182 | 178 |

The height coefficient is the weakest number here. It is a rule of thumb, not a
published regression — worth checking against the literature before shipping, and
worth stating in the UI as an estimate.

### Cadence → acceptable BPM

Two ratios actually work when running:

- **1:1** — one beat per step. `BPM = stepsPerMinute ± 4`
- **2:1 (half-time)** — one beat per two steps, which is where most normal music
  sits. `BPM = stepsPerMinute / 2 ± 2`

So a 175 cm runner at 5:00/km (174 spm) is in sync with tracks at **170–178 BPM**
or **85–89 BPM**. Anything else is a mismatch. 3:2 and other ratios are not worth
offering; they feel wrong to run to.

### Measured beats estimated

Exactly as the Fuel tab already prefers a measured sweat rate: any running watch
reports average cadence per run. If the user enters their real cadence at a known
pace, use it to re-fit the intercept and drop the height correction entirely.
That is strictly better than the model and should be the encouraged path.

### Honesty about the benefit

Tempo-matched music mainly reduces *perceived* exertion and helps hold a rhythm;
the evidence for a direct performance gain is weak and the effect sizes are
small. The UI copy should say something like "helps you hold a rhythm" rather
than promising free speed.

---

## 2. What this unlocks in the app

The genuinely novel part: **paces already vary per kilometre**, so the target BPM
varies through the race. A negative-split plan wants slower music early and
faster music late, and the app knows exactly which song lands where.

- **Fuel/Pace-style stat**: target cadence and BPM range for the current plan.
- **Music tab**: per-song badge — in sync, or "18 BPM too slow at km 18".
  Colour by the domain tokens already in the design system.
- **Plan timeline**: the existing unified timeline gains a BPM column.
- **Playlist builder**: Spotify search filtered to tracks inside the acceptable
  range for a chosen kilometre. Needs part 0 resolved.

## 3. Suggested build order

| Phase | Work | Notes |
| --- | --- | --- |
| 1 | `src/utils/cadence.ts` + tests. Height input beside weight on the Fuel settings sheet. Target cadence and BPM range shown per kilometre on the Pace tab. | No dependencies, no network. A couple of hours, useful on its own. |
| 2 | `src/services/bpm.ts`: ISRC → Deezer JSONP → `bpm` or preview-decode → beat detect, cached in localStorage by ISRC. Needs `external_ids.isrc`, which means fetching full track objects (the playlist-items response already carries them). | Add `web-audio-beat-detector`. Run lazily per visible row. |
| 3 | Per-song sync badges on Music and Plan: "in sync" or "18 BPM too slow at km 18", using the km each song actually lands on. | Depends on 1 and 2. |
| 4 | BPM-filtered Spotify search and a "build me a playlist for this race" generator that walks the pace plan. | Depends on 3. |

Phase 1 stands alone and is worth doing first regardless. Phase 2 is the one with
real unknowns left — not *whether* it works (that is verified) but how good
off-the-shelf beat detection is on 30 seconds of compressed audio, and how it
feels on a phone with a 40-track playlist. Prototype it against ten tracks you
know the tempo of before wiring it into the UI.
