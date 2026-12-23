import {ProfileTools} from './personal.jsx';
import Details from './details.jsx';
import ProfileTabs from './profile-tabs.jsx';
import {useEffect,useState} from 'react';
import {get,useRemote} from './remote.js';
import {directRoute,validId,profileRoute} from './intelligence.js';
import Past from './past.jsx';
import {Momentum} from './game-intelligence.jsx';
import {intelligence} from '../lib/scoring.js';
import {GameAnalytics} from './analytics.jsx';
const num=n=>typeof n==='number'&&Number.isFinite(n)?Math.round(n).toLocaleString():'Unavailable';
const date=d=>d&&Number.isFinite(Date.parse(d))?new Date(d).toLocaleDateString():'Unavailable';
const link=g=>g.id?profileRoute('game',g.id):profileRoute('place',g.placeId);
const play=g=>`https://www.roblox.com/games/${g.placeId}`;
function decode(param){try{return decodeURIComponent((param||'').replace(/^q:/,''));}catch{return '';}}
function GameTile({g}){return <article className="card catalog-game"><a className="catalog-game-link" href={'#'+link(g)}>{g.icon?<img src={g.icon} loading="lazy" alt=""/>:<span className="catalog-game-placeholder" aria-hidden="true"/>}<div><b>{g.name}</b>{g.creator&&<small>{g.creator}</small>}</div></a><div className="catalog-game-meta"><span>{g.playing==null?'Players unavailable':`${num(g.playing)} playing`}</span>{typeof g.rating==='number'&&<span>{Math.round(g.rating)}% liked</span>}</div>{g.maturity&&<small>{g.maturity}</small>}{g.id&&<div className="catalog-intelligence"><Momentum change={g.change24h}/><small>{g.score!=null?`Score ${g.score.toFixed(1)} / 100`:g.checked?'Not scored':'Open for intelligence'}</small><a href={'#game-'+g.id+'=analytics'}>Analytics →</a></div>}<div className="catalog-game-actions"><a className="section-link" href={'#'+link(g)}>Details</a><a className="play" href={play(g)} target="_blank" rel="noreferrer">Play</a></div></article>}
export default function Browse({param}){
 const initial=decode(param).slice(0,80);
 const [random,setRandom]=useState({}),[text,setText]=useState(initial),[scope,setScope]=useState('roblox'),[query,setQuery]=useState({search:initial,sort:'playing',page:1,cursor:'',scope:'roblox'}),[s,setS]=useState({games:[],busy:true}),[message,setMessage]=useState('');
 const searching=query.scope==='roblox'&&!!query.search;
 const surprise=async()=>{const exclude=random.game?.placeId;setRandom({busy:true});try{setRandom(await get(`/api/catalog?random=1${exclude?`&exclude=${exclude}`:''}`));}catch(e){setRandom({error:e.message});}};
 useEffect(()=>{let live=true;const append=query.page>1||!!query.cursor;
  setS(x=>({...x,games:append?x.games:[],busy:true,error:null}));
  const params=searching?{mode:'search',search:query.search,...(query.cursor?{cursor:query.cursor}:{})}:{mode:'catalog',search:query.search,sort:query.sort,page:query.page};
  get(`/api/catalog?${new URLSearchParams(params)}`).then(async d=>{
   if(!live)return;
   const ids=[...new Set((d.games||[]).map(g=>g.id).filter(validId))].slice(0,50);
   setS(x=>{const all=append?[...x.games,...(d.games||[])]:d.games||[];const seen=new Set();return {...d,games:all.filter(g=>validId(g.placeId)&&!seen.has(g.placeId)&&seen.add(g.placeId)),busy:false,scanning:!!ids.length};});
   if(ids.length)try{const scan=await get('/api/analytics?mode=scan&ids='+ids.sort((a,b)=>a-b).join(','));if(!live)return;const map=new Map((scan.rows||[]).map(r=>[r.id,r]));setS(x=>({...x,scanning:false,scanNotice:scan.partial?'Some intelligence inputs are unavailable.':null,games:x.games.map(g=>{const r=map.get(g.id);return r?{...g,...(r.game||{}),icon:g.icon,score:r.score,change24h:r.change24h,checked:true}:g;})}));}catch{if(live)setS(x=>({...x,scanning:false,scanNotice:'Scores could not be loaded. Open any game to retry its intelligence.'}));}
  }).catch(e=>live&&setS(x=>({...x,busy:false,scanning:false,error:e.message})));
  return()=>{live=false;};
 },[query,searching]);
 const find=e=>{e?.preventDefault();const v=text.trim();setMessage('');const route=directRoute(v),uni=v.match(/^universe:\s*(\d+)$/i);if(uni&&validId(uni[1])){location.hash='game-'+uni[1];return;}if(route?.startsWith('place-')){location.hash=route;return;}if(validId(v)){location.hash='place-'+v;return;}if(/^https?:\/\//i.test(v)||v.length>80||uni){setMessage('Enter a game name, Roblox game URL, place ID or universe:ID.');return;}setQuery({...query,search:v,scope,page:1,cursor:''});};
 const more=()=>setQuery(x=>searching?{...x,cursor:s.nextCursor}:{...x,page:x.page+1});
 return <div className="catalog-page"><header className="page-heading"><h1>Games</h1><p>Search Roblox experiences or explore the tracked catalog.</p></header>
 <section className="card catalog-controls"><form className="catalog-form" onSubmit={find}><label><span>Search experiences</span><input type="search" aria-label="Search all games" placeholder="Game name, ID or Roblox URL" value={text} maxLength={300} onChange={e=>setText(e.target.value)}/></label><button type="submit" className="surprise">Search</button></form>
 <div className="catalog-scope"><label><span>Search source</span><select aria-label="Search source" value={scope} onChange={e=>{setScope(e.target.value);setQuery(x=>({...x,scope:e.target.value,page:1,cursor:''}));}}><option value="roblox">Roblox search</option><option value="tracked">Tracked catalog</option></select></label>{!searching&&<label><span>Sort catalog</span><select aria-label="Sort catalog" value={query.sort} onChange={e=>setQuery({...query,sort:e.target.value,page:1,cursor:''})}><option value="playing">Most playing</option><option value="name">Name A–Z</option></select></label>}</div>
 {message&&<p role="alert">{message}</p>}<details><summary>Search coverage &amp; ID lookup</summary><p>Roblox search returns relevant public experiences, including games outside the tracked catalog. It does not expose a complete list of every experience. For an exact match, enter the place ID, a game URL, or <b>universe:ID</b> for a universe ID. Private, removed and access-restricted experiences may not be available. The tracked catalog is supplied by Rolimon’s, with Roblox charts as a fallback.</p></details></section>
 <div className="catalog-heading"><div><h2>{query.search?`Results for “${query.search}”`:'Browse tracked games'}</h2><small>{s.source||'Loading source…'}{s.coverage!=null?` · ${num(s.coverage)} tracked`:''} · {s.games.length} loaded{s.matched!=null?` of ${num(s.matched)} matches`:''}</small></div><button onClick={surprise} disabled={random.busy}>{random.busy?'Finding…':'Surprise me'}</button></div>
 {random.error&&<p className="warn">{random.error}</p>}{random.game&&<section className="card random-result"><h3>Random tracked game</h3><GameTile g={random.game}/><small>{random.source} · {num(random.coverage)} candidates (not all Roblox games)</small></section>}
 {s.notice&&<div className="warn"><span>{s.notice}</span><button onClick={()=>setQuery({...query,page:1,cursor:''})}>Retry Roblox search</button></div>}
 {s.scanning&&<small role="status">Checking scores and growth…</small>}{s.scanNotice&&<small>{s.scanNotice}</small>}<div className="catalog-grid">{s.games.map(g=><GameTile key={g.placeId} g={g}/>)}</div>
 {s.busy&&<p role="status">Loading games…</p>}{s.error&&<p className="warn" role="alert">{s.error} <button onClick={()=>setQuery({...query})}>Retry</button></p>}{!s.busy&&!s.error&&!s.games.length&&<section className="card"><h3>No games returned</h3><p>Try a different keyword or direct game ID{searching?', or switch to the tracked catalog':''}.</p></section>}
 {!s.busy&&!s.error&&(searching?!!s.nextCursor:!s.done&&!!s.games.length)&&<button className="catalog-more" disabled={s.scanning} onClick={more}>Load more games</button>}
 </div>
}
export function AnyGame({id,place,initial,favs,star,cmp=[],toggle,initialTab}){
 const s=useRemote(id?`/api/catalog?id=${id}`:`/api/catalog?place=${place}`),g=s.data?.game||initial,[tab,setTab]=useState(initialTab==='analytics'?'analytics':'overview');
 const growth=useRemote(g?.id?`/api/analytics?mode=game&id=${g.id}`:null),daily=useRemote(g?.id?`/api/past?id=${g.id}&range=24h`:null);
 const intel=intelligence(g,growth.data?.game,daily.data?.points);
 useEffect(()=>{if(initialTab==='analytics')setTab('analytics');},[initialTab]);
 if(!g)return <p>{s.error||'Loading game…'} {s.error&&<button onClick={s.retry}>Retry</button>}</p>;
 const facts=[['Playing',num(g.playing)],['Visits',num(g.visits)],['Favorites',num(g.favorites)],['Liked',g.rating==null?'Unavailable':`${Math.round(g.rating)}%`],['Genre',g.genre||'Unavailable'],['Server size',num(g.maxPlayers)],['Created',date(g.created)],['Updated',date(g.updated)]];
 const creatorRoute=validId(g.creatorId)&&['User','Group'].includes(g.creatorType)?'#'+profileRoute(g.creatorType==='User'?'player':'group',g.creatorId):null;
 return <div className="profile-page"><section className="card profile-identity"><div className="profile-identity-main">{g.icon?<img src={g.icon} alt=""/>:<span className="directory-pic directory-placeholder"/>}<div><h1>{g.name}</h1><p>By {creatorRoute?<a href={creatorRoute}>{g.creator}</a>:g.creator}</p><details className="game-identifiers"><summary>Game IDs</summary><small>Universe {g.id}</small><small>Place {g.placeId}</small></details></div></div><div className="actions"><a className="play" href={play(g)} target="_blank" rel="noreferrer">Play on Roblox</a>{toggle&&g.id&&<button disabled={cmp.length>=4&&!cmp.includes(g.id)} aria-pressed={cmp.includes(g.id)} onClick={()=>toggle(g.id)}>{cmp.includes(g.id)?'Remove from comparison':'Compare'}</button>}</div></section>
 <div className="profile-utility"><ProfileTools kind="game" id={g.id} name={g.name}/></div>
 <ProfileTabs sections={{overview:'Overview',analytics:'Analytics',details:'Badges, passes & more'}} value={tab} onChange={setTab}/>
 {tab==='overview'&&<><section className="card game-intel-summary"><div className="intel-heading"><h2>Game intelligence</h2><button onClick={()=>setTab('analytics')}>Full analytics →</button></div><div className="intel-overview-grid"><div><small>BloxRank Score</small><b>{growth.busy||daily.busy&&intel.score==null?'…':intel.score==null?'Not scored':intel.score.toFixed(1)}</b></div><div><small>Game Health</small><b>{daily.busy?'…':intel.health.score==null?'Not scored':intel.health.score.toFixed(1)}</b></div><div><small>24h momentum</small><Momentum change={intel.growth.change24h}/></div></div>{(growth.error||daily.error)&&<small>Some historical data is unavailable. Open analytics to retry.</small>}</section><div className="cards profile-metrics">{facts.map(([k,v])=><div className="card" key={k}><small>{k}</small><b>{v}</b></div>)}</div><section className="card profile-about"><h2>About</h2><p className="desc">{g.description||'No public description returned.'}</p></section><button className="profile-open-section" onClick={()=>setTab('analytics')}>View game analytics &amp; health score</button></>}
 {tab==='analytics'&&<><GameAnalytics key={`analytics-${g.id}`} g={g} growthState={growth} daily={daily}/><Past key={g.id} id={g.id} game={g} dailyState={daily}/></>}
 {tab==='details'&&<Details key={g.id} kind="game" id={g.id} title="Game details" initial="info"/>}
 <details className="profile-source"><summary>Data freshness</summary><p><small>Roblox metadata: {s.data?.retrievedAt?new Date(s.data.retrievedAt).toLocaleString():initial?'Leaderboard snapshot (may be stale)':'Update time unavailable'}. {s.error&&'Detail refresh failed.'}</small>{s.error&&<button onClick={s.retry}>Retry details</button>}</p></details></div>
}
