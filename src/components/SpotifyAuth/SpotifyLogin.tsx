import Icon from '../ui/Icon.tsx';

interface SpotifyLoginProps {
  isAuthenticated: boolean;
  onLogin: () => void;
  onLogout: () => void;
  /** Session restore in flight: the button waits rather than starting a login. */
  isRestoring?: boolean;
  /** Stretch to the container width, for use as a card or sheet action. */
  block?: boolean;
}

/**
 * The one Spotify connect/disconnect button in the app. It exists as its own
 * component because the same control appears on the Music tab and in the race
 * setup sheet, and the two must never drift apart in label or styling.
 */
export default function SpotifyLogin({
  isAuthenticated,
  onLogin,
  onLogout,
  isRestoring = false,
  block = false,
}: SpotifyLoginProps) {
  const blockClass = block ? ' btn-block' : '';

  if (isAuthenticated) {
    return (
      <button
        type="button"
        className={`btn btn-spotify-connected${blockClass}`}
        onClick={onLogout}
        aria-label="Disconnect Spotify"
      >
        <Icon name="spotify" size={18} />
        Spotify connected
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`btn btn-spotify${blockClass}`}
      onClick={onLogin}
      disabled={isRestoring}
    >
      <Icon name="spotify" size={18} />
      {isRestoring ? 'Checking session…' : 'Connect Spotify'}
    </button>
  );
}
