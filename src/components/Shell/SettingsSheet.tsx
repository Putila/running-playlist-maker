import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon.tsx';
import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import Sheet from '../ui/Sheet.tsx';
import {
  LANGUAGE_NAMES,
  SUPPORTED_LANGUAGES,
  activeLanguage,
  changeLanguage,
  type Language,
} from '../../i18n/index.ts';
import { useTheme, type ThemePreference } from '../../hooks/useTheme.ts';
import { APP_REVISION, formatBuildTime } from '../../utils/buildInfo.ts';
import { getActiveLocale } from '../../utils/locale.ts';
import { clearBpmCache, countCachedBpm } from '../../services/bpm.ts';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  /** A tempo scan in progress, so settings can show it rather than hide it. */
  bpmProgress?: { done: number; total: number } | null;
}

/** Each language named in itself, so it reads whichever one is active. */
const LANGUAGE_OPTIONS: SegmentedOption<Language>[] = SUPPORTED_LANGUAGES.map(
  (language) => ({ value: language, label: LANGUAGE_NAMES[language] }),
);

/**
 * Discard every cache the browser might be holding and refetch the document.
 *
 * The real fix for a stale app is the Cache-Control headers in firebase.json —
 * this is the escape hatch for when something is already cached, whether by the
 * browser, a CDN edge, or an iOS home-screen web app, which are all beyond the
 * page's control once they have a copy.
 *
 * The cache-busting query parameter is the part that actually works: a plain
 * reload can still be answered from the HTTP cache, while a URL the cache has
 * never seen cannot be.
 */
async function hardReload(): Promise<void> {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
  } catch {
    // Cache Storage is unavailable or blocked; the reload below still helps.
  }

  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    }
  } catch {
    // No service worker today, but unregistering costs nothing if one appears.
  }

  const url = new URL(window.location.href);
  url.searchParams.set('reload', String(Date.now()));
  window.location.replace(url.toString());
}

/**
 * App-level settings, as opposed to race-level ones.
 *
 * Split from the race setup sheet on purpose: race name, date and start time
 * belong to the event being planned, while language, theme and which build is
 * running belong to the app. Mixing them made the language switcher hard to find.
 */
export default function SettingsSheet({
  open,
  onClose,
  bpmProgress = null,
}: SettingsSheetProps) {
  const { t } = useTranslation();
  const { preference, setPreference } = useTheme();
  const [reloading, setReloading] = useState(false);
  // Read once per open rather than per render: it parses JSON out of
  // localStorage, and it cannot change while the sheet is on screen.
  const [cachedTempos, setCachedTempos] = useState(() => countCachedBpm());

  const themeOptions: SegmentedOption<ThemePreference>[] = [
    { value: 'system', label: t('settings.theme.system') },
    { value: 'light', label: t('settings.theme.light') },
    { value: 'dark', label: t('settings.theme.dark') },
  ];

  const buildTime = formatBuildTime(getActiveLocale());

  const onReload = useCallback(() => {
    setReloading(true);
    void hardReload();
  }, []);

  const forgetTempos = useCallback(() => {
    clearBpmCache();
    setCachedTempos(0);
  }, []);

  return (
    <Sheet open={open} title={t('settings.title')} onClose={onClose}>
      <div className="section-label">{t('settings.language')}</div>
      <Segmented
        options={LANGUAGE_OPTIONS}
        value={activeLanguage()}
        onChange={changeLanguage}
        ariaLabel={t('settings.language')}
      />

      <div className="section-label">{t('settings.theme.label')}</div>
      <Segmented
        options={themeOptions}
        value={preference}
        onChange={setPreference}
        ariaLabel={t('settings.theme.label')}
      />

      <div className="section-label">{t('settings.tempoData')}</div>
      {bpmProgress ? (
        <>
          <div className="settings-progress" aria-hidden="true">
            <div
              className="settings-progress-fill"
              style={{
                width: `${bpmProgress.total === 0 ? 0 : Math.round((bpmProgress.done / bpmProgress.total) * 100)}%`,
              }}
            />
          </div>
          <p className="card-note num" role="status">
            {t('settings.tempoChecking', {
              done: bpmProgress.done,
              total: bpmProgress.total,
            })}
          </p>
        </>
      ) : (
        <p className="card-note">
          {cachedTempos > 0
            ? t('settings.tempoStored', { count: cachedTempos })
            : t('settings.tempoNone')}
        </p>
      )}
      {cachedTempos > 0 && !bpmProgress && (
        <button
          type="button"
          className="btn btn-ghost btn-block btn-sm"
          onClick={forgetTempos}
        >
          {t('settings.tempoForget')}
        </button>
      )}

      <div className="section-label">{t('settings.build')}</div>
      <dl className="settings-build">
        <div className="settings-build-row">
          <dt>{t('settings.version')}</dt>
          <dd className="num">{APP_REVISION}</dd>
        </div>
        {buildTime && (
          <div className="settings-build-row">
            <dt>{t('settings.builtAt')}</dt>
            <dd className="num">{buildTime}</dd>
          </div>
        )}
      </dl>

      <button
        type="button"
        className="btn btn-block"
        onClick={onReload}
        disabled={reloading}
      >
        <Icon name="sync" size={18} className={reloading ? 'settings-spin' : undefined} />
        {reloading ? t('settings.reloading') : t('settings.hardReload')}
      </button>
      <p className="card-note">{t('settings.hardReloadNote')}</p>
    </Sheet>
  );
}
