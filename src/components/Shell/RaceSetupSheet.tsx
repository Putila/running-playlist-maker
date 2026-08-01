import { useTranslation } from 'react-i18next';

import Sheet from '../ui/Sheet.tsx';
import Icon from '../ui/Icon.tsx';
import Segmented, { type SegmentedOption } from '../ui/Segmented.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { daysUntil, formatLongDate } from '../../utils/raceDates.ts';
import {
  LANGUAGE_NAMES,
  SUPPORTED_LANGUAGES,
  activeLanguage,
  changeLanguage,
  type Language,
} from '../../i18n/index.ts';

interface RaceSetupSheetProps {
  open: boolean;
  onClose: () => void;
}

/** Each language named in itself, so it is readable whichever one is active. */
const LANGUAGE_OPTIONS: SegmentedOption<Language>[] = SUPPORTED_LANGUAGES.map(
  (language) => ({ value: language, label: LANGUAGE_NAMES[language] }),
);

/**
 * Race identity, language and account settings: what race, when it starts, which
 * language the app speaks and which Spotify account the playlists come from.
 * Everything here is persisted.
 */
export default function RaceSetupSheet({ open, onClose }: RaceSetupSheetProps) {
  const { t } = useTranslation();
  const {
    setup,
    updateSetup,
    isAuthenticated,
    isRestoringAuth,
    authError,
    login,
    logout,
  } = useRace();

  const days = daysUntil(setup.raceDateIso);

  return (
    <Sheet open={open} title={t('setup.title')} onClose={onClose}>
      <div className="field">
        <label className="field-label" htmlFor="setup-name">
          {t('setup.raceName')}
        </label>
        <input
          id="setup-name"
          className="input"
          type="text"
          value={setup.raceName}
          onChange={(event) => updateSetup({ raceName: event.target.value })}
          placeholder="Helsinki Half Marathon"
        />
      </div>

      <div className="field-row">
        <div className="field">
          <label className="field-label" htmlFor="setup-date">
            {t('setup.raceDate')}
          </label>
          <input
            id="setup-date"
            className="input input-num"
            type="date"
            value={setup.raceDateIso}
            onChange={(event) => updateSetup({ raceDateIso: event.target.value })}
          />
        </div>
        <div className="field">
          <label className="field-label" htmlFor="setup-start">
            {t('setup.startTime')}
          </label>
          <input
            id="setup-start"
            className="input input-num"
            type="time"
            value={setup.raceStartTime}
            onChange={(event) =>
              updateSetup({ raceStartTime: event.target.value })
            }
          />
        </div>
      </div>

      <p className="card-note">
        {formatLongDate(setup.raceDateIso)}
        {days !== null && days >= 0 && (
          <>
            {' · '}
            <strong>
              {days === 0
                ? t('setup.today')
                : t('setup.daysToGo', { count: days })}
            </strong>
          </>
        )}
        {'. '}
        {t('setup.startTimeNote')}
      </p>

      <div className="section-label">{t('setup.language')}</div>
      <Segmented
        options={LANGUAGE_OPTIONS}
        value={activeLanguage()}
        onChange={changeLanguage}
        ariaLabel={t('setup.language')}
      />

      <div className="section-label">{t('setup.spotify')}</div>
      {isAuthenticated ? (
        <button
          type="button"
          className="btn btn-spotify-connected btn-block"
          onClick={logout}
        >
          <Icon name="spotify" size={18} />
          {t('spotify.disconnect')}
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-spotify btn-block"
          onClick={login}
          disabled={isRestoringAuth}
        >
          <Icon name="spotify" size={18} />
          {isRestoringAuth ? t('spotify.checking') : t('spotify.connect')}
        </button>
      )}
      {authError && <div className="error-text">{authError}</div>}
      <p className="card-note">{t('setup.privacyNote')}</p>
    </Sheet>
  );
}
