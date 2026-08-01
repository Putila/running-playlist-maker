import { useTranslation } from 'react-i18next';

import Icon, { type IconName } from '../ui/Icon.tsx';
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

interface BottomTabBarProps {
  active: TabId;
  onChange: (tab: TabId) => void;
  /** Tabs to mark as needing attention, e.g. no playlist chosen yet. */
  incomplete?: TabId[];
}

/**
 * Persistent thumb-level navigation. Every destination stays one tap away so a
 * returning user can jump straight to the one thing they came to change.
 */
export default function BottomTabBar({
  active,
  onChange,
  incomplete = [],
}: BottomTabBarProps) {
  const { t } = useTranslation();

  return (
    <nav className="tabbar" aria-label={t('nav.ariaLabel')}>
      {TABS.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            className={`tabbar-item tabbar-${tab.id} ${isActive ? 'tabbar-item-active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onChange(tab.id)}
          >
            <span className="tabbar-icon">
              <Icon name={tab.icon} size={22} strokeWidth={isActive ? 2.4 : 2} />
              {incomplete.includes(tab.id) && !isActive && (
                <span className="tabbar-dot" aria-hidden="true" />
              )}
            </span>
            <span className="tabbar-label">{t(`nav.${tab.id}`)}</span>
          </button>
        );
      })}
    </nav>
  );
}
