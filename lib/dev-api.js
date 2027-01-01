// Local Vite adapter only; production still uses the original Vercel handlers.
import games from '../api/games.js';
import catalog from '../api/catalog.js';
import past from '../api/past.js';
import trends from '../api/trends.js';
import directory from '../api/directory.js';
import details from '../api/details.js';
import analytics from '../api/analytics.js';
import archive from '../api/archive.js';
import indexer from '../api/indexer.js';
import suite from '../api/suite.js';
import robloxAuth from '../api/roblox-auth.js';
import v5 from '../api/v5.js';
export const routes = Object.freeze({'/api/games':games,'/api/catalog':catalog,'/api/past':past,'/api/trends':trends,'/api/directory':directory,'/api/details':details,'/api/analytics':analytics,'/api/archive':archive,'/api/indexer':indexer,'/api/suite':suite,'/api/roblox-auth':robloxAuth,'/api/v5':v5});
const LIMIT=64*1024;
export function devMiddleware(handlers=routes){return (req,res,next)=>{
 let pathname;try{pathname=new URL(req.url,'http://localhost').pathname;}catch{return next();}
 if(!Object.hasOwn(handlers,pathname))return next();
 const handler=handlers[pathname];
 res.status=code=>{res.statusCode=code;return res;};
 res.json=value=>{res.setHeader('Content-Type','application/json; charset=utf-8');return res.end(JSON.stringify(value));};
 const fail=(code,message)=>{if(!res.headersSent&&!res.destroyed){res.setHeader('Cache-Control','no-store');res.status(code).json({error:message});}else if(!res.writableEnded)res.destroy();};
 const run=()=>Promise.resolve().then(()=>handler(req,res)).catch(()=>fail(500,'Local API request failed.'));
 if(!['POST','PUT','PATCH'].includes(req.method)||req.body!==undefined)return void run();
 // Node's IncomingMessage does not have Vercel's parsed body. Forward bounded UTF-8 to the handler.
 const length=Number(req.headers['content-length']);
 if(Number.isFinite(length)&&length>LIMIT){req.resume();return fail(413,'Request body too large.');}
 const chunks=[];let size=0,stopped=false;
 req.on('data',chunk=>{if(stopped)return;size+=chunk.length;if(size>LIMIT){stopped=true;chunks.length=0;fail(413,'Request body too large.');return;}chunks.push(chunk);});
 req.on('end',()=>{if(stopped)return;req.body=Buffer.concat(chunks).toString('utf8');void run();});
 req.on('error',()=>{stopped=true;fail(400,'Could not read request body.');});
};}
