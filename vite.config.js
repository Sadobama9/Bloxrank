import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import games from './api/games.js';
import catalog from './api/catalog.js';
import past from './api/past.js';
import trends from './api/trends.js';
import directory from './api/directory.js';
const api={name:'api',configureServer(s){const routes={'/api/games':games,'/api/catalog':catalog,'/api/past':past,'/api/trends':trends,'/api/directory':directory};s.middlewares.use((req,res,next)=>{const handler=routes[new URL(req.url,'http://x').pathname];if(!handler)return next();res.status=c=>{res.statusCode=c;return res;};res.json=b=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(b));};handler(req,res).catch(e=>{res.status(500).json({error:e.message});});});}};
export default defineConfig({plugins:[react(),api]});
