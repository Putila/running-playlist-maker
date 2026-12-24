import type { IconName } from '../ui/Icon.tsx';
import type { TabId } from '../../types/index.ts';

interface TabDefinition {
  id: TabId;
  icon: IconName;
}

/** Labels live in the translations; only the identity and icon are static. */
export const TABS: TabDefinition[] = [
  { id: 'route', icon: 'map' },
  { id: 'pace', icon: 'stopwatch' },
  { id: 'music', icon: 'music' },
  { id: 'fuel', icon: 'droplet' },
  { id: 'plan', icon: 'calendar' },
];
