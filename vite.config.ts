import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Bound to IPv4 on purpose. Vite otherwise listens on [::1] only, and
    // Spotify forbids `localhost` as a redirect URI while allowing
    // `http://127.0.0.1` — so the dev redirect URI would resolve to nothing.
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
})
