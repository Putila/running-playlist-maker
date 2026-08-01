import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';

interface TopBarProps {
  title: string;
  subtitle?: string;
  /** Headline figure on the right, e.g. the projected finish time. */
  metric?: string;
  metricLabel?: string;
  /** Race identity: name, date, start time, Spotify account. */
  onRaceSetup?: () => void;
  /** App preferences: language, appearance, build info. */
  onSettings?: () => void;
}

/**
 * Compact sticky header. Deliberately holds only three things: where you are,
 * the one number the whole plan turns on, and the way into race setup.
 */
export default function TopBar({
  title,
  subtitle,
  metric,
  metricLabel,
  onRaceSetup,
  onSettings,
}: TopBarProps) {
  const { t } = useTranslation();

  return (
    <header className="topbar">
      <div className="topbar-titles">
        <h1 className="topbar-title truncate">{title}</h1>
        {subtitle && <span className="topbar-subtitle truncate">{subtitle}</span>}
      </div>

      {metric && (
        <div className="topbar-metric">
          <span className="topbar-metric-value num">{metric}</span>
          {metricLabel && (
            <span className="topbar-metric-label">{metricLabel}</span>
          )}
        </div>
      )}

      {onRaceSetup && (
        <button
          type="button"
          className="btn-icon"
          onClick={onRaceSetup}
          aria-label={t('shell.settings')}
        >
          <Icon name="calendar" size={20} />
        </button>
      )}

      {onSettings && (
        <button
          type="button"
          className="btn-icon"
          onClick={onSettings}
          aria-label={t('settings.open')}
        >
          <Icon name="settings" size={20} />
        </button>
      )}
    </header>
  );
}
