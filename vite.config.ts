import { execSync } from 'node:child_process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Short commit hash of the build, or 'dev' when git is unavailable.
 *
 * This exists because a deployed-but-stale app is otherwise indistinguishable
 * from a deployed-and-current one: without a visible build stamp there is no way
 * for someone on a phone to tell whether they are looking at the new version.
 */
function gitRevision(): string {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
  } catch {
    return 'dev'
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_REVISION__: JSON.stringify(gitRevision()),
    __APP_BUILT_AT__: JSON.stringify(new Date().toISOString()),
  },
  server: {
    // Bound to IPv4 on purpose. Vite otherwise listens on [::1] only, and
    // Spotify forbids `localhost` as a redirect URI while allowing
    // `http://127.0.0.1` — so the dev redirect URI would resolve to nothing.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
})
