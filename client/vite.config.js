import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      // Use import.meta.dirname (ESM-native, no __dirname warning)
      '@': import.meta.dirname + '/src',
    },
  },
  // Serve the top-level public/ folder so /assets/cards.json and
  // /assets/optimized/** resolve correctly in the browser without copying files.
  publicDir: '../public',
  server: {
    fs: {
      allow: ['..'],
    },
  },
})
