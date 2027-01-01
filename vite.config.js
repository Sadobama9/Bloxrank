import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {devMiddleware} from './lib/dev-api.js';
const api={name:'api',configureServer(server){server.middlewares.use(devMiddleware());}};
export default defineConfig({plugins:[react(),api]});
