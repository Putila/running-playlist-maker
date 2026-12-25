# running-playlist-maker (the app is called mara-helper)

A phone-first race planner for a half marathon or marathon. Built around the
**Helsinki Half Marathon, 22 August 2026**, but it works for any race you have a
GPX file for.

The example route, [`examplemaps/helsinkihalf2026.gpx`](examplemaps/helsinkihalf2026.gpx), is the Helsinki Half 2026 course with its drinking and cheering points; the file was made with GPS Visualizer.

Live: <https://mara-helper.web.app>

It answers four questions:

- **Where do I run?** Load a GPX route, see the course, elevation and every aid
  station with the time you will reach it.
- **How fast?** Set a target finish, pick a pacing strategy, and compare
  scenarios side by side to see what each pace actually costs you.
- **What do I eat and drink?** Carb loading for the days before, hydration from
  the day before to the finish, and an in-race gel and drink schedule pinned to
  the real drinking stations on your route.
- **What am I listening to?** Import a Spotify playlist and see which song is
  playing at which kilometre, whether it runs out before the finish, and whether
  its tempo matches your cadence where it plays.

## The five tabs

| Tab | What it holds |
| --- | --- |
| **Route** | GPX upload, saved routes, map / route-only / linear views, elevation, aid stations with arrival clock times |
| **Pace** | Target-finish stepper, presets, five pacing strategies, per-kilometre splits, target cadence and the BPM windows that match it, and a Compare view with scenarios, a divergence chart, a pace band and Riegel equivalents |
| **Music** | Spotify playlist import, coverage against race duration, tap-to-reorder running order, per-song tempo matching, search, save back to Spotify |
| **Fuel** | Hourly carb/fluid/sodium targets, the race schedule on the actual stations, 3-day carb loading, pre-race and in-race hydration |
| **Plan** | Countdown, key numbers, one unified race timeline merging fuel + stations + songs, a derived race-day checklist, and a week-by-week training plan |

Everything you enter — target time, body weight, race date, checklist ticks — is
kept in your browser's local storage, so it is all still there next time.

## Install it on a phone

It is a PWA. Open the site, then **Share → Add to Home Screen** (iOS) or
**Install app** (Android). It launches fullscreen with its own icon.

## Running it locally

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm run build        # type-check + production build to dist/
npm run test         # unit tests (Vitest)
npm run test:e2e     # end-to-end tests (Playwright, mobile + desktop)
npx tsc -b --noEmit  # type-check only
```

The dev server binds IPv4 on purpose: Spotify rejects `localhost` as a redirect
URI but allows `http://127.0.0.1`.

## Spotify setup

The app uses **Authorization Code with PKCE**. There is no client secret and no
backend — nothing but your browser ever holds a token.

1. Create an app at <https://developer.spotify.com/dashboard>.
2. Register the redirect URIs. **Spotify matches them byte for byte, and a
   trailing slash is a different URI** — this is the single most common way to
   get `redirect_uri: Not matching configuration`. Register exactly:
   - `https://mara-helper.web.app` — no trailing slash, matches `.env.production`
   - `http://127.0.0.1:5173/callback` — matches the `.env` below
3. Create a `.env` (gitignored) with your client ID:

   ```
   VITE_SPOTIFY_CLIENT_ID=your_client_id
   VITE_SPOTIFY_REDIRECT_URI=http://127.0.0.1:5173/callback
   ```

   Whatever you put here must appear character-for-character in the dashboard.

   `.env.production` already overrides the redirect URI for deployed builds, so
   a production build picks up the Firebase URL automatically.
4. A new Spotify app is in **Development Mode**: only up to 25 users you add by
   email in the dashboard can log in. Add your friends there.

Scopes requested, and nothing more:
`playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private`

Access tokens are refreshed automatically before they expire, so a session
survives longer than an hour and survives closing the tab.

## Deploying

```bash
npm run build
firebase deploy --only hosting
```

`firebase.json` and `.firebaserc` are checked in and point at the `mara-helper`
project. Hashed assets are cached for a year; `index.html` is not cached, so a
deploy is picked up immediately.

## A note on tempo matching

Songs are checked against your **step rate** — every footfall, both legs,
typically 150-190/min — not stride rate, which is half that. Two ratios are
offered: one beat per step, and one beat per two steps, which is where most music
sits. Anything else feels wrong to run to.

Two honest caveats the app also states on screen:

- Running to the beat mainly lowers *perceived* effort and helps hold a rhythm.
  The evidence that it makes you faster is weak.
- The step rate is estimated from your height unless you measure it. The height
  coefficient is a rule of thumb, not a published regression, so if your watch
  reports cadence, entering it under Pace → Cadence → Adjust is strictly better.

### Where tempo comes from

Spotify's `audio-features` endpoint (the one that returned `tempo`) was
deprecated in November 2024 and returns 403 for any app created since — the
reference page still documents the field, which is misleading. So:

1. Spotify still supplies `external_ids.isrc`, embedded in track data the app
   already fetches, at no extra request.
2. That ISRC is looked up on Deezer, which publishes a tempo for roughly a sixth
   of tracks.
3. For the rest, the 30-second preview is downloaded and the tempo measured in
   the browser with `web-audio-beat-detector`.

Measured accuracy on a 20-track sample: 19 within ±2 BPM. No backend, no API key
and no cost, but three things to know:

- **It is behind a button on purpose.** A preview is about 0.5 MB, so a 40-track
  playlist is roughly 19 MB. Results are cached in this browser permanently, so
  each track is only ever measured once.
- **Deezer is reached by JSONP**, which means executing what their server returns
  as script. Fine among friends; it is the one reason to add a proxy later.
- **Deezer's API terms have not been reviewed.** Read them before this goes
  public.

Nothing Spotify supplies is cached beyond immediate use — only the ISRC leaves
Spotify, and an ISRC is an industry identifier rather than Spotify's data.

## A note on the nutrition numbers

The fuelling and hydration guidance follows mainstream ACSM / Jeukendrup
consensus ranges — carbohydrate by race duration, fluid from a modelled sweat
rate, sodium from sweat concentration. It is general guidance, not individual
medical or dietetic advice, and the app says so on every Fuel view.

Two things worth knowing:

- The sweat rate is **modelled** from your body mass, pace and the forecast
  unless you measure it. The Fuel tab has a sweat-test calculator: weigh
  yourself before and after a long run in similar weather, record what you
  drink, and use the measured number instead. It beats the estimate outright.
- Practise all of it in training. Nothing new on race day.

## Project layout

```
src/
  utils/           pure logic, all unit-tested
    fueling.ts       carb loading, hydration, in-race targets
    raceSchedule.ts  GPX waypoints -> aid stations -> fuel schedule
    paceCompare.ts   scenarios, pace band, Riegel predictions
    pacingStrategies.ts, pace.ts, timing.ts, geo.ts, gpx.ts, coach.ts
    raceDates.ts     local-date and race-clock helpers
    cadence.ts       pace + height -> step rate -> matching BPM windows
    songColors.ts    the one palette shared by map, strip and legend
    spotify.ts       PKCE auth, token refresh, 429 backoff, typed errors
  services/
    bpm.ts           ISRC -> Deezer -> published tempo or measured from preview
  state/RaceStore.tsx   single source of truth for the whole plan
  components/
    Shell/           header, bottom tab bar / side rail, race setup sheet
    Screens/         one per tab
    ui/              Icon, Segmented, Stepper, Sheet, Stat
    Map/ Pace/ Fuel/ Plan/ Playlist/ Coach/
  index.css        design tokens (light + dark), reset, shared primitives
```

`src/index.css` is the design system. Colours and sizes come from its custom
properties only — no raw hex values in component CSS — which is what makes light
mode work without a second set of rules.

## Docs

- [`docs/v1.1-plan.md`](docs/v1.1-plan.md), [`docs/v2.0-plan.md`](docs/v2.0-plan.md) — earlier plans
- [`docs/bpm-cadence-plan.md`](docs/bpm-cadence-plan.md) — research behind BPM / cadence matching
- [`docs/next-steps.md`](docs/next-steps.md) — what shipped, the accuracy gate, and what deliberately did not

## Licence

MIT, see [`LICENSE`](LICENSE). One dependency is not: `react-leaflet` is under the Hippocratic License 2.1.

Written with AI coding agents under my direction and review.
