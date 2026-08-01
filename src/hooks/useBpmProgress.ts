import { useSyncExternalStore } from 'react';

import { getBpmJob, subscribeBpmJob } from '../services/bpmProgress.ts';

/**
 * The tempo scan currently running anywhere in the app, or null.
 *
 * Lets the shell show progress for work started on a screen the runner has since
 * navigated away from — a thousand-track mix scan is long enough that leaving the
 * Music tab is the normal thing to do.
 */
export function useBpmProgress() {
  return useSyncExternalStore(subscribeBpmJob, getBpmJob, () => null);
}
