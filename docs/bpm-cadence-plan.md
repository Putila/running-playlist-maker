# Plan: match song BPM to running cadence

Status: **proposal, not built.** Written 2026-07-31.

The idea: the app already knows which song plays at which kilometre and at what
pace. If it also knew each song's BPM, it could tell you which songs in your
playlist fight your cadence, and help you build one that does not.

Three parts, in dependency order:

1. A cadence model — pace + height → target steps per minute → target BPM range.
   **No external data needed. Buildable today.**
2. A BPM source for Spotify tracks. **Blocked on a verification step below.**
3. A BPM-filtered playlist builder. Depends on 2.

---

## 0. The blocking question: can we get BPM at all?

Spotify's `GET /v1/audio-features/{id}` used to return `tempo` (BPM). I believe
it was **deprecated in late November 2024**, together with `audio-analysis`,
`recommendations`, related-artists, featured-playlists and the 30-second
`preview_url`, and that **only applications that already had extended quota
access before that date kept working**. A Spotify app created in 2026 and sitting
in Development Mode — which is exactly what mara-helper has — would then get
`403 Forbidden` on that endpoint.

**This is from memory and has not been verified. Verify it first — everything
below depends on the answer, and it is a 15-minute check.**

The definitive test is not the documentation, it is the app's own token:

```bash
# With a valid access token from the app (dev tools -> Application ->
# Session storage -> spotify_access_token):
curl -i -H "Authorization: Bearer $TOKEN" \
  https://api.spotify.com/v1/audio-features/11dFghVXANMlKmJXsNCbNl
```

- `200` with a `tempo` field → **everything below is unnecessary**. Read `tempo`
  straight from Spotify, cache it per track for the session only (the Developer
  Terms forbid persistent caching of Spotify content), and skip to part 1.
- `403` → the deprecation applies to us. Continue to the alternatives.

Also confirm, in the same session, that the full track object still returns
`external_ids.isrc`. The ISRC is the join key to every third-party BPM database,
so if it is present the alternatives are all viable.

### If we do get a 403

| Source | BPM data | Browser-callable? | Notes |
| --- | --- | --- | --- |
| **Deezer public API** | `bpm` on the track object; `/track/isrc:{isrc}` looks up by ISRC | **No** — no permissive CORS headers, needs a proxy | Best coverage/effort ratio. Free, no auth for public endpoints. BPM is sometimes `0` or wrong. |
| **GetSongBPM** | Purpose-built, searchable by BPM | Needs a key; check CORS | Free tier **requires a visible backlink** to getsongbpm.com. Acceptable, but it is a licensing obligation to honour. |
| **AcousticBrainz** | Has BPM, matched by MBID | API status uncertain | Project stopped collecting data (~2022). Downloadable dumps could work fully offline, but they are large and matching Spotify → MBID adds a hop. |
| **Client-side audio analysis** | Would be ideal | — | Dead end: `preview_url` is deprecated too, and the Web Playback SDK does not expose raw PCM. |
| **Manual entry** | Whatever you type | Yes | Tedious for a 30-track playlist, but a fine escape hatch and a good fallback for tracks a lookup misses. |

Every row above except manual entry is **also unverified** and should be checked
before being chosen — particularly the CORS behaviour, which decides whether a
backend is needed at all. Test it from the browser console on the deployed
origin, not from `curl`; `curl` ignores CORS and will mislead you.

### Architecture if a proxy is needed

This app is deliberately backend-free, so adding one is a real cost. Keep it as
small as possible:

- One HTTP endpoint: `GET /bpm?isrc=...` → `{ isrc, bpm, source }`.
- Cache every answer by ISRC forever. BPM does not change. With ~5 users and a
  few hundred tracks the cache is warm almost immediately and the upstream sees
  almost no traffic.
- **Cloudflare Workers** is the better fit than Firebase Functions: the free tier
  covers this use a thousand times over, Workers KV gives the cache for free, and
  it needs no billing account. Firebase Functions would keep everything in one
  project but requires the Blaze (pay-as-you-go) plan — verify whether that is
  still true before deciding.
- Third-party BPM is *not* Spotify content, so caching it does not run into the
  Spotify Developer Terms' no-caching rule. Only the ISRC and the BPM get stored
  — no track names, no artwork.
- Expected cost: **€0/month** at this scale on either platform.

---

## 1. The cadence model

This part needs nothing external and is worth building regardless of how part 0
resolves — a target cadence per kilometre is useful on its own.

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

| Phase | Work | Depends on |
| --- | --- | --- |
| 0 | Run the two `curl`/console checks above. Write down what you found. | — |
| 1 | `src/utils/cadence.ts` + tests; height input next to weight on the Fuel settings sheet; target cadence/BPM shown on the Pace tab. | nothing |
| 2 | BPM source + proxy + per-track cache; per-song sync badges on Music and Plan. | phase 0 |
| 3 | BPM-filtered search and "build me a playlist for this race" generator. | phase 2 |

Phase 1 is a couple of hours and delivers something useful on its own. Do not
start phase 2 before phase 0 is answered — the answer changes whether a backend
exists at all, and that is the single biggest architectural decision in this
feature.
