import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // `npm run dev` shows the page of this folder with the backend that runs on this computer.
  server: { proxy: { '/api': 'http://localhost:3000', '/preview': 'http://localhost:3000' } },
})
