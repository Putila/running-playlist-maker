import { useTranslation } from 'react-i18next';

import Sheet from '../ui/Sheet.tsx';
import Icon from '../ui/Icon.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { daysUntil, formatLongDate } from '../../utils/raceDates.ts';

interface RaceSetupSheetProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Race identity and account: what race, when it starts, and which Spotify
 * account the playlists come from. Everything here is persisted.
 *
 * App-level preferences (language, appearance, which build is running) live in
 * SettingsSheet instead — those belong to the app rather than to the event being
 * planned, and mixing the two made the language switcher hard to find.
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
      {authError && <div className="error-text">{t(authError)}</div>}
      <p className="card-note">{t('setup.privacyNote')}</p>
    </Sheet>
  );
}
