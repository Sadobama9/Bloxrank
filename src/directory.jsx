import {ProfileTools} from './personal.jsx';
import Details from './details.jsx';
import ProfileTabs from './profile-tabs.jsx';
import {useEffect,useState} from 'react';
import {get} from './remote.js';
import {validId,directRoute} from './intelligence.js';
const fmt=v=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString():'Unavailable';
const date=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):'Unavailable';
const base=kind=>kind==='player'?'players':'groups';
const route=(kind,id)=>`#${base(kind)}=${id}`;
const official=(kind,id)=>`https://www.roblox.com/${kind==='player'?`users/${id}/profile`:`communities/${id}`}`;
const api=(kind,mode,params)=>'/api/directory?'+new URLSearchParams({kind,mode,...params});
function useLookup(url){const [state,setState]=useState({}),[retry,setRetry]=useState(0);useEffect(()=>{let live=true;setState(url?{busy:true,url}:{});if(url)get(url).then(data=>live&&setState({data,url})).catch(e=>live&&setState({error:e.message,url}));return()=>{live=false;};},[url,retry]);return {...(state.url===url?state:url?{busy:true}:{}),retry:()=>setRetry(x=>x+1)};}
function Status({s}){return s.busy?<p role="status">Loading public Roblox data…</p>:s.error?<div className="warn" role="alert">{s.error} <button onClick={s.retry}>Retry</button></div>:null;}
function Pic({src,label=''}){return src?<img className="directory-pic" src={src} alt={label} loading="lazy"/>:<span className="directory-pic directory-placeholder" aria-hidden="true">◇</span>;}
function Verified({yes}){return yes?<span className="verified" title="Roblox verified badge" aria-label="Verified"> ✓</span>:null;}
function Metric({label,value}){return <div className="card"><small>{label}</small><b>{value}</b></div>;}
function usePager(){const [cursor,setCursor]=useState(''),[prev,setPrev]=useState([]);return {cursor,prev,next:n=>{setPrev(x=>[...x,cursor]);setCursor(n)},back:()=>{setCursor(prev.at(-1)||'');setPrev(x=>x.slice(0,-1));}};}
function PageButtons({pager,next}){return (pager.prev.length>0||next)?<div className="actions"><button disabled={!pager.prev.length} onClick={pager.back}>Previous page</button><button disabled={!next} onClick={()=>pager.next(next)}>Next page →</button></div>:null;}
function GameList({kind,id}){const pager=usePager(),s=useLookup(api(kind,'games',{id,cursor:pager.cursor}));return <section><h2>Public experiences</h2><Status s={s}/>{s.data&&<><small>Published experiences returned by Roblox. {s.data.statsError?'Some game statistics are unavailable.':''}</small>{!s.data.items.length?<div className="card"><p>No public experiences returned.</p></div>:<div className="directory-list">{s.data.items.map(g=><article key={g.id} className="directory-item"><Pic src={g.icon}/><div><b><a href={`#game-${g.id}`}>{g.name||`Experience ${g.id}`}</a></b><small>{fmt(g.playing)} playing · {fmt(g.visits)} visits</small></div>{g.placeId&&<a className="play" href={`https://www.roblox.com/games/${g.placeId}`} target="_blank" rel="noreferrer">Play</a>}</article>)}</div>}<PageButtons pager={pager} next={s.data.nextCursor}/></>}</section>;}
function Memberships({p}){const [filter,setFilter]=useState('');const groups=(p.groups||[]).filter(g=>`${g.name} ${g.role}`.toLowerCase().includes(filter.toLowerCase()));return <section><h2>Group memberships</h2>{p.groups===null?<p className="info">{p.groupsError||'Unavailable'}</p>:<><input className="directory-filter" type="search" placeholder="Filter returned groups" aria-label="Filter memberships" value={filter} onChange={e=>setFilter(e.target.value)}/><div className="directory-list">{groups.map(g=><article className="directory-item" key={g.id}><div><b><a href={route('group',g.id)}>{g.name}<Verified yes={g.verified}/></a></b><small>{g.role||'Role unavailable'} · {fmt(g.members)} members</small></div><a href={route('group',g.id)} aria-label={`Open ${g.name}`}>→</a></article>)}</div>{!groups.length&&<p>{filter?'No memberships match your filter.':'No public memberships returned.'}</p>}</>}</section>;}
function CommunityRoles({p}){
 const [empty,setEmpty]=useState(false),roles=p.roles||[],visible=roles.filter(r=>empty||r.members!==0);
 return <section className="card community-roles"><details><summary><b>Community roles</b><small>{p.roles===null?'Unavailable':roles.length+' roles'}</small></summary>{p.roles===null?<p>{p.rolesError||'Unavailable'}</p>:<><div className="role-list">{visible.map(r=><div className="role-item" key={r.id}><div><b>{r.name}</b><small>Rank {fmt(r.rank)}{r.description?' · '+r.description:''}</small></div><div><b>{fmt(r.members)}</b><small>members</small></div></div>)}</div>{roles.some(r=>r.members===0)&&<button onClick={()=>setEmpty(v=>!v)}>{empty?'Hide empty roles':'Show '+roles.filter(r=>r.members===0).length+' empty roles'}</button>}<small>Role counts can overlap.</small></>}</details></section>;
}
const playerSections={overview:'Overview',games:'Experiences',groups:'Communities',avatar:'Avatar & items',activity:'Activity & history'};
const groupSections={overview:'Overview',games:'Experiences',members:'Members & roles',store:'Store',activity:'Activity & history'};
function Profile({kind,id}){
 const s=useLookup(api(kind,'profile',{id})),p=s.data,[tab,setTab]=useState('overview');
 if(!p)return <Status s={s}/>;
 const player=kind==='player';
 return <div className="profile-page"><p className="profile-back"><a href={'#'+base(kind)}>← Back to {player?'players':'groups'}</a></p>
 <section className="card profile-identity"><div className="profile-identity-main"><Pic src={p.icon} label={p.name}/><div><h1>{player?p.displayName||p.name:p.name}<Verified yes={p.verified}/></h1><p>{player?'@'+p.name:'Roblox community'}</p><small>ID {p.id}</small></div></div><a className="play" href={official(kind,p.id)} target="_blank" rel="noreferrer">View on Roblox ↗</a></section>
 <ProfileTools kind={kind} id={p.id} name={p.displayName||p.name}/>
 <ProfileTabs sections={player?playerSections:groupSections} value={tab} onChange={setTab}/>
 {tab==='overview'&&<><div className="cards profile-metrics">{player?<><Metric label="Connections" value={fmt(p.counts?.friends)}/><Metric label="Followers" value={fmt(p.counts?.followers)}/><Metric label="Following" value={fmt(p.counts?.followings)}/><Metric label="Joined" value={date(p.created)}/><Metric label="Groups returned" value={fmt(p.groups?.length)}/></>:<><Metric label="Members" value={fmt(p.members)}/><Metric label="Roles returned" value={fmt(p.roles?.length)}/><Metric label="Public entry" value={p.open==null?'Unavailable':p.open?'Allowed':'Restricted'}/></>}</div>
 {player&&p.banned===true&&<p className="warn">Roblox marks this account as banned.</p>}
 {!player&&<section className="card profile-about"><h2>Owner</h2>{p.owner?.id?<a href={route('player',p.owner.id)}>{p.owner.displayName||p.owner.name||p.owner.id}</a>:'Unavailable'}</section>}
 <section className="card profile-about"><h2>About</h2><p className="desc">{p.description||'No public description returned.'}</p></section>
 {!player&&p.shout&&<section className="card profile-about"><h2>Community shout</h2><p className="desc">{p.shout.body||'No public shout text'}</p><small>{p.shout.poster?.id?<a href={route('player',p.shout.poster.id)}>{p.shout.poster.displayName||p.shout.poster.name}</a>:null}{p.shout.updated?' · '+date(p.shout.updated):''}</small></section>}
 {player&&Object.values(p.countsErrors||{}).some(Boolean)&&<p><small>Some profile counts are restricted or temporarily unavailable.</small></p>}
 <div className="profile-quicklinks">{Object.entries(player?playerSections:groupSections).filter(([k])=>k!=='overview').map(([k,label])=><button key={k} onClick={()=>setTab(k)}>{label} →</button>)}</div></>}
 {tab==='games'&&<GameList kind={kind} id={p.id}/>}
 {tab==='groups'&&<Memberships p={p}/>}
 {tab==='avatar'&&<Details key="avatar" kind={kind} id={p.id} title="Avatar & inventory" initial="avatar" only={['avatar','outfits','inventory','collectibles','marketplace']}/>}
 {tab==='members'&&<><CommunityRoles p={p}/><Details kind={kind} id={p.id} roles={p.roles} title="Browse members" only={['members']}/></>}
 {tab==='store'&&<Details kind={kind} id={p.id} title="Published marketplace items" only={['marketplace']}/>}
 {tab==='activity'&&<Details kind={kind} id={p.id} roles={p.roles} title="Public activity & history" initial="history" only={player?['history','badges','favorites','friends','followers','following','presence']:['history','info','announcements','allies','enemies','social','forums']}/>}
 <details className="profile-source"><summary>Data availability</summary><p>Public Roblox data retrieved {new Date(p.retrievedAt).toLocaleString()}. Missing values are not estimated. Some sections depend on Roblox privacy settings and account eligibility. No private data is accessed.</p></details></div>
}
function SearchResults({kind,q}){const pager=usePager(),s=useLookup(api(kind,'search',{q,cursor:pager.cursor}));return <><Status s={s}/>{s.data&&<><h2>Results for “{q}”</h2>{s.data.total!=null&&<small>{fmt(s.data.total)} reported matches</small>}{!s.data.items.length?<section className="card"><p>No matches found. Try a different name or an exact ID.</p></section>:<div className="directory-list">{s.data.items.map(p=><a className="directory-item" key={p.id} href={route(kind,p.id)}><Pic src={p.icon}/><div><b>{p.displayName||p.name}<Verified yes={p.verified}/></b><small>{kind==='player'?'@'+p.name:`${fmt(p.members)} members`} · ID {p.id}</small></div><span aria-hidden="true">→</span></a>)}</div>}<PageButtons pager={pager} next={s.data.nextCursor}/></>}</>;}
function decode(param){try{return param?.startsWith('q:')?decodeURIComponent(param.slice(2)):'';}catch{return '';}}
export default function Directory({kind,param}){
 const q=decode(param),id=validId(param)?param:null,[input,setInput]=useState(q),[err,setErr]=useState('');
 const label=kind==='player'?'Players':'Groups';useEffect(()=>{setInput(q);setErr('');},[q,id]);
 function submit(e){e.preventDefault();const v=input.trim(),r=directRoute(v);setErr('');if(validId(v)){location.hash=route(kind,v);return;}if(r?.startsWith(base(kind)+'=')){location.hash=r;return;}if(v.length<2||v.length>50||v.includes('://')){setErr('Enter a name, numeric ID, or matching Roblox profile URL.');return;}location.hash=base(kind)+'=q:'+encodeURIComponent(v);}
 if(id)return <Profile key={`${kind}-${id}`} kind={kind} id={id}/>;
 return <><header className="page-heading"><h1>Roblox {label}</h1><p>{kind==='player'?'Search public accounts by username, display name or ID.':'Find Roblox communities by name or ID.'}</p></header><form className="directory-search" onSubmit={submit}><input type="search" value={input} onChange={e=>setInput(e.target.value)} placeholder={kind==='player'?'Username, ID or profile URL':'Group name, ID or community URL'} aria-label={`Search ${label}`}/><button type="submit">Search</button></form>{err&&<p role="alert">{err}</p>}{param&&!q&&<p className="warn">Enter a valid Roblox ID or name.</p>}{q.length>=2&&q.length<=50?<SearchResults key={q} kind={kind} q={q}/>:<section className="card"><h3>Find a {kind==='player'?'player':'community'}</h3><p>Paste the Roblox link or enter the name. Open a result to browse its public profile information, experiences and more.</p></section>}</>;
}
