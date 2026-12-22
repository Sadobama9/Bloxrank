import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import handler from './api/games.js';

// Serves /api/games during `npm run dev`, using the same code Vercel runs.
const api = { name: 'api', configureServer(s) {
  s.middlewares.use('/api/games', (req, res) => {
    res.status = c => { res.statusCode = c; return res; };
    res.json = b => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(b)); };
    handler(req, res);
  });
} };
// Empty service worker: Android browsers need one to show notifications.
const sw = { name: 'sw', generateBundle() { this.emitFile({ type: 'asset', fileName: 'sw.js', source: '// BloxRank notifications' }); } };
export default defineConfig({ plugins: [react(), api, sw] });
