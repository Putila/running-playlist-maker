import Sheet from '../ui/Sheet.tsx';
import Icon from '../ui/Icon.tsx';
import { useRace } from '../../state/RaceStore.tsx';
import { daysUntil, formatLongDate } from '../../utils/raceDates.ts';

interface RaceSetupSheetProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Race identity and account settings: what race, when it starts, and which
 * Spotify account the playlists come from. Everything here is persisted.
 */
export default function RaceSetupSheet({ open, onClose }: RaceSetupSheetProps) {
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
    <Sheet open={open} title="Race setup" onClose={onClose}>
      <div className="field">
        <label className="field-label" htmlFor="setup-name">
          Race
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
            Race date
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
            Start time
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
            <strong>{days === 0 ? 'today' : `${days} days to go`}</strong>
          </>
        )}
        . The start time is what turns your splits into clock times at each
        drinks station.
      </p>

      <div className="section-label">Spotify</div>
      {isAuthenticated ? (
        <button
          type="button"
          className="btn btn-spotify-connected btn-block"
          onClick={logout}
        >
          <Icon name="spotify" size={18} />
          Disconnect Spotify
        </button>
      ) : (
        <button
          type="button"
          className="btn btn-spotify btn-block"
          onClick={login}
          disabled={isRestoringAuth}
        >
          <Icon name="spotify" size={18} />
          {isRestoringAuth ? 'Checking session…' : 'Connect Spotify'}
        </button>
      )}
      {authError && <div className="error-text">{authError}</div>}
      <p className="card-note">
        Playlist and track data comes from Spotify. Nothing is stored anywhere
        but your own browser.
      </p>
    </Sheet>
  );
}
