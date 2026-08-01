/**
 * Whichever tempo scan is currently running, published app-wide.
 *
 * A scan can be long: the mixer will happily be handed a thousand tracks, and at
 * roughly a second each over a phone connection that is a quarter of an hour. It
 * keeps running when you switch tabs, so without something like this the only
 * evidence it is alive is on the screen you left.
 *
 * Deliberately a module-level store subscribed to with useSyncExternalStore
 * rather than a React context. A provider would mean threading state through the
 * shell and touching every component that starts a scan; this way the only writer
 * is useBpmAnalysis and the only readers are the shell and the settings sheet.
 * Exactly one scan runs at a time — the queue inside useBpmAnalysis is
 * sequential — so a single slot is enough.
 */

export interface BpmJob {
  done: number;
  total: number;
  /** Where it was started from, so the indicator can say what is being scanned. */
  source: 'playlist' | 'mix' | 'search';
}

let current: BpmJob | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function setBpmJob(job: BpmJob | null): void {
  // Reference equality is what useSyncExternalStore compares, so an unchanged
  // job must not be republished as a new object or every tick re-renders.
  if (job === null && current === null) return;
  if (
    job !== null &&
    current !== null &&
    job.done === current.done &&
    job.total === current.total &&
    job.source === current.source
  ) {
    return;
  }
  current = job;
  emit();
}

export function getBpmJob(): BpmJob | null {
  return current;
}

export function subscribeBpmJob(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
