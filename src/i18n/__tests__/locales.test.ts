import { describe, it, expect } from 'vitest';

import en from '../locales/en.ts';
import fi from '../locales/fi.ts';

/**
 * Structural guarantees about the translations.
 *
 * The type system checks that a key used in code exists in `en`. It cannot check
 * that `fi` has the same keys, that a placeholder survived translation, or that
 * someone did not paste English into the Finnish file — all of which are silent
 * at build time and only visible to whoever happens to open that screen in that
 * language. These are the checks that catch it instead.
 */

type Leaf = string;
type Tree = { [key: string]: Tree | Leaf };

/** Every leaf string, keyed by its dotted path. */
function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else for (const [nested, leaf] of flatten(value, path)) out.set(nested, leaf);
  }
  return out;
}

const EN = flatten(en as unknown as Tree);
const FI = flatten(fi as unknown as Tree);

/** {{name}} and {{count}} style placeholders. */
function placeholders(value: string): string[] {
  return [...value.matchAll(/\{\{\s*([A-Za-z0-9_]+)/g)].map((m) => m[1]).sort();
}

/** <num>…</num> style tags consumed by <Trans components={{ … }}>. */
function tags(value: string): string[] {
  return [...value.matchAll(/<([A-Za-z][A-Za-z0-9]*)>/g)].map((m) => m[1]).sort();
}

describe('translation completeness', () => {
  it('has at least the whole app translated, not a token sample', () => {
    // A guard against a namespace file silently reverting to "{}".
    expect(EN.size).toBeGreaterThan(500);
  });

  it('has no Finnish key missing from English', () => {
    expect([...FI.keys()].filter((key) => !EN.has(key))).toEqual([]);
  });

  it('has no English key missing from Finnish', () => {
    // A missing key falls back to English at runtime, which reads as a bug
    // rather than crashing — so nothing else would catch it.
    expect([...EN.keys()].filter((key) => !FI.has(key))).toEqual([]);
  });
});

describe('translation integrity', () => {
  it('keeps every interpolation placeholder in the Finnish', () => {
    const drifted: string[] = [];
    for (const [key, value] of EN) {
      const target = FI.get(key);
      if (target === undefined) continue;
      const from = placeholders(value).join(',');
      const to = placeholders(target).join(',');
      if (from !== to) drifted.push(`${key}: en[${from}] vs fi[${to}]`);
    }
    // A dropped placeholder renders a sentence with a hole in it.
    expect(drifted).toEqual([]);
  });

  it('keeps every <Trans> tag in the Finnish', () => {
    const drifted: string[] = [];
    for (const [key, value] of EN) {
      const target = FI.get(key);
      if (target === undefined) continue;
      const from = tags(value).join(',');
      const to = tags(target).join(',');
      if (from !== to) drifted.push(`${key}: en[${from}] vs fi[${to}]`);
    }
    expect(drifted).toEqual([]);
  });

  it('has no empty Finnish value', () => {
    expect([...FI].filter(([, value]) => value.trim() === '').map(([k]) => k)).toEqual([]);
  });

  it('pairs every plural key with its counterpart', () => {
    for (const source of [EN, FI]) {
      const missing: string[] = [];
      for (const key of source.keys()) {
        if (key.endsWith('_one') && !source.has(key.replace(/_one$/, '_other'))) {
          missing.push(key);
        }
        if (key.endsWith('_other') && !source.has(key.replace(/_other$/, '_one'))) {
          missing.push(key);
        }
      }
      expect(missing).toEqual([]);
    }
  });

  it('leaves no Finnish value identical to the English except where that is correct', () => {
    // Words that really are the same in Finnish. Listed explicitly rather than
    // pattern-matched, so adding one is a deliberate decision.
    const ALLOWED_IDENTICAL = new Set([
      'app.name', // brand
      'fuel.foods.bagel.name', // a bagel is a bagel
    ]);

    const suspicious = [...EN]
      .filter(([key, value]) => FI.get(key) === value)
      .filter(([key]) => !ALLOWED_IDENTICAL.has(key))
      .filter(([, value]) => {
        // Order matters: strip placeholders and tags, then unit words, and only
        // then punctuation — doing punctuation first turns 'ml/h' into 'mlh',
        // which no longer matches the unit list.
        const stripped = value
          .replace(/\{\{[^}]*\}\}/g, ' ')
          .replace(/<\/?[A-Za-z][A-Za-z0-9]*>/g, ' ')
          .replace(/\b(km|m|g|ml|mg|kg|L|BPM|h|min|spm|Spotify|Deezer|GPX|English|Suomi)\b/gi, ' ')
          .replace(/[0-9\s×·—–\-:/.,()%°]/g, '')
          .trim();
        // Nothing but units and punctuation left, so identity is expected.
        return stripped.length > 2;
      })
      .map(([key, value]) => `${key}: ${value}`);

    expect(suspicious).toEqual([]);
  });
});
