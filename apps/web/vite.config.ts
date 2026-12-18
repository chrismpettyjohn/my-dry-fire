import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  envPrefix: ['VITE_', 'DISABLE_SIGNUP'],
  server: {host: 'localhost', port: 5175, strictPort: true},
});
