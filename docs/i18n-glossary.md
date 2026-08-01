# Translation conventions and Finnish glossary

Read this before touching `src/i18n/locales/*.json`. Consistent terminology is
most of what makes a translation feel native; a screen that calls cadence
*askeltiheys* and the next one *askelfrekvenssi* reads like two apps.

## Conventions

- **Keys are namespaced by feature**: `common.*`, `nav.*`, `route.*`, `pace.*`,
  `music.*`, `fuel.*`, `plan.*`, `cadence.*`, `tempo.*`, `mix.*`, `spotify.*`.
  Nest one level deeper for a component: `pace.splits.title`.
- **`en.json` is the source of truth for the type system.** A key that exists in
  `fi.json` but not `en.json` is dead; a key missing from `fi.json` falls back to
  English at runtime, which is a visible bug rather than a crash.
- **Never concatenate translated fragments.** Word order differs; Finnish puts
  the case ending on the noun. Use interpolation (`{{count}} km jäljellä`) or
  `<Trans>` for embedded markup.
- **Use i18next plurals** (`_one` / `_other`) rather than a ternary in the
  component. Finnish pluralises like English here, but the *case* often changes,
  which a ternary in JSX cannot express.
- **Numbers and dates go through `src/utils/locale.ts`**, never `toFixed()` or a
  hardcoded locale. Finnish writes 21,42 km and 22.8.2026.
- **Tone: informal singular** (sinä-muoto). This is a personal training app, not
  an institution talking to a citizen.

## Glossary

| English | Finnish | Note |
| --- | --- | --- |
| race | kilpailu | |
| race day | kilpailupäivä | |
| route / course | reitti | |
| pace | vauhti | |
| average pace | keskivauhti | |
| split (one km) | kilometriaika | *väliaika* is a checkpoint time, not a km |
| target finish | tavoiteaika | |
| finish time | maaliaika | |
| elevation gain / loss | nousu / lasku | |
| aid / drinking station | juomapiste | |
| gel | geeli | |
| cadence | askeltiheys | |
| steps per minute (spm) | askelta minuutissa | abbreviate as **askelta/min** |
| stride | askelpari | the factor-of-two trap; avoid entirely |
| tempo (music) | tempo | keep **BPM** as BPM, it is used in Finnish |
| beat | isku | "one beat per step" → *yksi isku per askel* |
| playlist | soittolista | |
| running order | soittojärjestys | |
| song / track | kappale | |
| carb loading | hiilihydraattitankkaus | |
| carbs | hiilihydraatit (prose) / hiilarit (labels) | The colloquial *hiilarit* is what Finnish runners say and fits a stat tile; full prose uses *hiilihydraatti*. Do not mix the two inside one sentence. |
| hydration | nesteytys | |
| fluid | neste | |
| sweat rate | hikoilunopeus | |
| sodium | natrium | |
| serving | annos | |
| body mass / weight | paino | |
| temperature | lämpötila | |
| humidity | ilmankosteus | |
| training plan | harjoitusohjelma | |
| long run | pitkä lenkki | |
| week | viikko | |
| checklist | muistilista | |
| countdown | laskuri | prefer a sentence: *22 päivää jäljellä* |
| even split | tasainen vauhti | |
| negative split | kiihtyvä vauhti | not a literal translation, but it is what it means |
| progressive build | nouseva vauhti | |
| conservative start | varovainen aloitus | |
| elevation adjusted | korkeuserot huomioiden | |
| half marathon | puolimaraton | |
| marathon | maraton | |
| fullscreen | koko näyttö | |
| settings / your details | omat tiedot | |
| estimate | arvio | |
| measured | mitattu | |

## Units

Leave `km`, `m`, `g`, `ml`, `mg`, `kg`, `°C`, `%`, `BPM`, `min/km` as they are —
they are identical in Finnish. Only `spm` needs expanding to `askelta/min`.
