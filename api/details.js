import {cached,json,validId,cacheResponse} from '../lib/providers.js';
import {authConfig,readSession,BADGE_SCOPE} from '../lib/roblox-auth.js';
const lists={player:{history:['users','/v1/users/:id/username-history'],badges:['apis','/cloud/v2/users/:id/inventory-items'],collectibles:['inventory','/v1/users/:id/assets/collectibles'],favorites:['games','/v2/users/:id/favorite/games'],friends:['friends','/v1/users/:id/friends'],followers:['friends','/v1/users/:id/followers'],following:['friends','/v1/users/:id/followings'],presence:['presence','/v1/presence/users'],outfits:['avatar','/v2/avatar/users/:id/outfits'],avatar:['avatar','/v4/avatar/users/:id'],inventory:['inventory','/v2/users/:id/inventory/:assetType'],marketplace:['catalog','/v1/search/items/details']},group:{members:['groups','/v1/groups/:id/users'],allies:['groups','/v1/groups/:id/relationships/allies'],enemies:['groups','/v1/groups/:id/relationships/enemies'],wall:['groups','/v2/groups/:id/wall/posts'],forums:['groups','/v1/groups/:id/forums'],announcements:['groups','/v1/groups/:id/announcements'],history:['groups','/v1/groups/:id/name-history'],info:['groups','/v1/groups/:id'],marketplace:['catalog','/v1/search/items/details'],social:['groups','/v1/groups/:id/social-links']},game:{badges:['badges','/v1/universes/:id/badges'],passes:['apis','/game-passes/v1/universes/:id/game-passes'],info:['games','/v1/games'],votes:['games','/v1/games/votes'],media:['games','/v1/games/:id/media'],recommendations:['games','/v1/games/recommendations/game/:id']}};
const known={player:{friends:'Roblox requires authentication to view friends lists (since November 2, 2026).',followers:'Roblox requires authentication to view follower lists.',following:'Roblox requires authentication to view following lists.',presence:'Roblox requires authentication for presence data. BloxRank does not track player location or online status.'},group:{wall:'Community walls were retired. Use community forums on Roblox.',forums:'Community forums require an eligible logged-in Roblox account.',social:'Social links are restricted by Roblox account eligibility. View the community on Roblox.'}};
const assetTypes=new Set(['2','8','11','12','17','18','19','41','42','43','44','45','46','47','64','65','66','67','68','69','70','71','72','73','74','75','76','77','78','79']);
const publicFields=new Set('id name displayName username description created updated rank memberCount price priceInRobux recentAveragePrice serialNumber assetId assetType assetTypeId enabled isEnabled statistics awardedCount pastDayAwardedCount winRatePercentage playing visits favoritedCount maxPlayers genre genre_l1 genre_l2 upVotes downVotes rootPlaceId creator owner user role group shout body poster publicEntryAllowed isLocked hasVerifiedBadge isForSale isLimited isLimitedUnique iconImageId imageId videoHash mediaType universeId rootPlace placeId minimumMembershipLevel isAllGenre allowedGearGenres allowedGearCategories copyingAllowed createVipServersAllowed studioAccessToApisAllowed avatarType scales bodyColors playerAvatarType type targetId sellerName userId groupId creatorId creatorType productId avatarModel assets assetIds accessories assetName title content message text publishedAt createdAt updatedAt awardedAt relatedGroup groupRelationships height width head depth proportion bodyType version announcement author posterId oldName newName changeDate avatar model asset assetList headColor torsoColor leftArmColor rightArmColor leftLegColor rightLegColor headColorId torsoColorId leftArmColorId rightArmColorId leftLegColorId rightLegColorId itemType bundleType creatorTargetId creatorName creatorHasVerifiedBadge priceStatus lowestPrice lowestResalePrice itemRestrictions itemStatus itemCreatedUtc itemUpdatedUtc favoriteCount saleCount originalPrice isOnHold currentVersionId isEditable isDefault canonicalUrlPath'.split(' '));
function publicOnly(v,depth=0){
 if(v==null||typeof v==='boolean'||typeof v==='number')return v;
 if(typeof v==='string')return v.slice(0,10000);
 if(depth>=7)return null;
 if(Array.isArray(v))return v.slice(0,100).map(x=>publicOnly(x,depth+1));
 if(typeof v==='object')return Object.fromEntries(Object.entries(v).filter(([k])=>publicFields.has(k)).map(([k,x])=>[k,publicOnly(x,depth+1)]));
 return null;
}
const cdn=v=>{try{const u=new URL(v);return u.protocol==='https:'&&(u.hostname==='rbxcdn.com'||u.hostname.endsWith('.rbxcdn.com'))?u.href:null;}catch{return null;}};
const read=url=>cached(url.href,120000,()=>json(url.href));
function unpack(b,k,s){if(!b||typeof b!=='object'||b.errors||b.error)throw Error('Unexpected response');if(s==='avatar'||(k==='group'&&s==='info'))return [b];for(const v of [b,b.data,b.items,b.outfits,b.gamePasses,b.relatedGames,b.games,b.relatedGroups,b.groupRelationships,b.relationships,b.announcements,b.nameHistory])if(Array.isArray(v))return v;throw Error('Unexpected response');}
// Open Cloud inventory receipts are sensitive to the requesting visitor's authorization.
// Request only badges, never return other inventory items or internal receipt paths.
// Resolve public badge metadata independently, without transmitting the visitor token.
let badgeMetadataBlockedUntil=0;
async function ownedBadges(b,id){
 if(!Array.isArray(b?.inventoryItems)||b.errors||b.error)throw Error('Unexpected inventory response');
 const prefix='users/'+id+'/inventory-items/',seen=new Set(),rows=[];
 for(const item of b.inventoryItems.slice(0,8)){
  const badgeId=item?.badgeDetails?.badgeId;
  if(typeof item?.path!=='string'||!item.path.startsWith(prefix)||!validId(badgeId)||seen.has(String(badgeId)))continue;
  seen.add(String(badgeId));const d={id:Number(badgeId)};
  if(typeof item.addTime==='string'&&Number.isFinite(Date.parse(item.addTime)))d.awardedAt=new Date(item.addTime).toISOString();
  rows.push(d);
 }
 for(let i=0;i<rows.length&&Date.now()>=badgeMetadataBlockedUntil;i+=3){
  await Promise.all(rows.slice(i,i+3).map(async item=>{
   try{
    const url='https://badges.roblox.com/v1/badges/'+item.id;
    const meta=await cached(url,600000,async()=>{
     const r=await fetch(url,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(2500)});
     if(!r.ok){if([401,403,429].includes(r.status))badgeMetadataBlockedUntil=Date.now()+60000;throw Error('Badge metadata unavailable');}
     return r.json();
    });
    if(Number(meta?.id)!==item.id)return;
    for(const k of ['name','description','created','updated','enabled','statistics','awardingUniverse'])if(meta[k]!=null)item[k]=meta[k];
   }catch{}
  }));
 }
 return rows;
}
export default async function handler(req,res){
 const p=new URL(req.url,'http://localhost').searchParams,k=p.get('kind'),id=p.get('id'),section=p.get('section'),cursor=p.get('cursor')||'',role=p.get('role')||'',assetType=p.get('assetType')||'8';
 const spec=Object.hasOwn(lists,k)&&Object.hasOwn(lists[k],section)?lists[k][section]:null;
 const relationship=k==='group'&&['allies','enemies'].includes(section);
 if(!spec||!validId(id)||cursor.length>1024||(relationship&&cursor&&!/^\d{1,8}$/.test(cursor))||(section==='inventory'&&!assetTypes.has(assetType))||(role&&(!validId(role)||k!=='group'||section!=='members'))||req.method&&req.method!=='GET')return res.status(400).json({error:'Invalid details request'});
 const official=k==='player'?`https://www.roblox.com/users/${id}/profile`:k==='group'?`https://www.roblox.com/communities/${id}`:null;
 const playerBadges=k==='player'&&section==='badges',config=playerBadges?authConfig():null,session=playerBadges?readSession(req,config):null;
 if(playerBadges){
  res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('Vary','Cookie');
  if(!session?.user||!session.scopes?.includes(BADGE_SCOPE))return res.status(200).json({items:null,status:'auth_required',error:config?'Connect your Roblox account to read experience badges permitted by Roblox.':'The BloxRank owner must configure Roblox OAuth before this section can work.',authAvailable:!!config,authUrl:config?'/api/roblox-auth?mode=start&id='+id:null,authorized:false,official,retryable:false});
  // A numeric OAuth subject can be domain-scoped. Only match a public profile to
  // the user's official profile URL AND subject, not a guessed cross-domain ID.
  if(session.user.subject!==id||!session.user.profileUrl||![`https://www.roblox.com/users/${id}/profile`,`https://www.roblox.com/users/${id}/profile/`].includes(session.user.profileUrl))return res.status(200).json({items:null,status:'restricted',error:'Connected access is limited to your own verified Roblox inventory. Open Roblox API Connection to browse your own badges.',authorized:true,official,retryable:false});
 }
 const restricted=Object.hasOwn(known,k)&&Object.hasOwn(known[k],section)?known[k][section]:null;
 const unavailable=(status,error,retryable=false)=>{res.setHeader('Cache-Control','no-store');return res.status(200).json({items:null,status,error,retryable,official});};
 if(restricted)return unavailable(section==='wall'?'retired':'restricted',restricted);
 const [host,path]=spec;const url=new URL(`https://${host}.roblox.com${path.replace(':id',id).replace(':assetType',assetType)}`);
 if(k==='group'&&section==='members'&&role)url.pathname=`/v1/groups/${id}/roles/${role}/users`;
 if(relationship){url.search=new URLSearchParams({'model.startRowIndex':cursor||'0','model.maxRows':'25'});}
 else if(section==='marketplace'){
  url.search=new URLSearchParams({Category:'1',CreatorType:k==='player'?'User':'Group',CreatorTargetId:id,IncludeNotForSale:'true',Limit:'30',...(cursor?{Cursor:cursor}:{})});
 }
 else if(k==='game'&&['info','votes'].includes(section))url.searchParams.set('universeIds',id);
 else if(k==='game'&&section==='recommendations'){url.searchParams.set('MaxRows','15');url.searchParams.set('IsTruncatedResultsEnabled','false');if(cursor)url.searchParams.set('PaginationKey',cursor);}
 else if(k==='game'&&section==='passes'){url.searchParams.set('passView','Full');url.searchParams.set('pageSize','25');if(cursor)url.searchParams.set('pageToken',cursor);}
 else if(playerBadges){url.searchParams.set('filter','badges=true');url.searchParams.set('maxPageSize','8');if(cursor)url.searchParams.set('pageToken',cursor);}
 else if(k==='player'&&section==='outfits'){url.searchParams.set('itemsPerPage','25');if(cursor)url.searchParams.set('paginationToken',cursor);}
 else if(k==='player'&&section==='avatar')url.searchParams.set('selectionTypes','AvatarModel');
 else if(!['info','media','recommendations'].includes(section)){url.searchParams.set('limit','25');url.searchParams.set('sortOrder','Desc');if(cursor)url.searchParams.set('cursor',cursor);}
 try{
  let b;
  if(session){
   const r=await fetch(url.href,{headers:{Accept:'application/json',Authorization:'Bearer '+session.token},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Object.assign(Error('Roblox badge request denied'),{status:r.status});b=await r.json();
  }else b=await read(url);
  let items=playerBadges?await ownedBadges(b,id):unpack(b,k,section);
  if(section==='marketplace')items=items.filter(x=>Number(x.creatorTargetId)===Number(id)&&x.creatorType===(k==='player'?'User':'Group'));
  items=items.slice(0,100).map(x=>publicOnly(x));
  let preview=null,images={};
  if(section==='avatar'){try{const thumb=new URL('https://thumbnails.roblox.com/v1/users/avatar?'+new URLSearchParams({userIds:id,size:'420x420',format:'Png',isCircular:'false'}));const r=await read(thumb);preview=cdn(r.data?.find(x=>Number(x.targetId)===Number(id)&&x.state==='Completed')?.imageUrl);}catch{}}
  // One or two optional batched thumbnail calls, with fixed Roblox hosts and validated IDs.
  const assets=section==='avatar'?(items[0]?.avatarModel?.assets||items[0]?.assets||[]):items;
  const spec=section==='outfits'?['users/outfits','userOutfitIds',x=>x.id]:section==='badges'?['badges/icons','badgeIds',x=>x.id]:['avatar','collectibles','inventory','marketplace'].includes(section)?['assets','assetIds',x=>x.assetId??x.id]:null;
  if(spec){
   const [path,param,key]=spec,main=assets.filter(x=>x&&x.itemType!=='Bundle'),ids=[...new Set(main.map(key).filter(validId))].slice(0,50);
   const bundles=section==='marketplace'?[...new Set(assets.filter(x=>x?.itemType==='Bundle').map(x=>x.id).filter(validId))].slice(0,50):[];
   const batch=async(path,param,ids,prefix)=>{if(!ids.length)return;try{const thumb=new URL('https://thumbnails.roblox.com/v1/'+path+'?'+new URLSearchParams({[param]:ids.join(','),size:'150x150',format:'Png',isCircular:'false'}));const result=playerBadges?await json(thumb.href):await read(thumb);for(const r of result.data||[])if(r.state==='Completed'&&validId(r.targetId)&&cdn(r.imageUrl))images[prefix+r.targetId]=cdn(r.imageUrl);}catch{}};
   await Promise.all([batch(path,param,ids,'item:'),batch('bundles/thumbnails','bundleIds',bundles,'bundle:')]);
  }
  const next=relationship?(Number.isSafeInteger(b.nextRowIndex)&&b.nextRowIndex>Number(cursor||0)&&b.nextRowIndex<Number(b.totalGroupCount)?String(b.nextRowIndex):null):[b.nextPageCursor,b.nextPageToken,b.paginationToken,b.nextPaginationKey].find(v=>typeof v==='string'&&v&&v!==cursor&&v.length<=1024)||null;
  if(playerBadges)res.setHeader('Cache-Control','private, no-store, max-age=0');else cacheResponse(res,120);return res.status(200).json({items,nextCursor:next,preview,images,source:session?'Roblox Open Cloud · authorized inventory':'Roblox',authorized:!!session,retrievedAt:new Date().toISOString()});
 }
 catch(e){if(playerBadges&&[401,403].includes(e.status)){res.setHeader('Cache-Control','private, no-store, max-age=0');return res.status(200).json({items:null,status:session&&e.status===403?'restricted':'auth_required',error:session&&e.status===403?'Roblox does not grant your signed-in account permission to view these badges. The inventory may be private or limited to its owner.':config?'Roblox requires an authorized session to view earned badges. Connect your Roblox account to view what its privacy settings permit.':'Roblox now requires authenticated badge access. The BloxRank owner must configure Roblox OAuth before this section can work.',authAvailable:!!config,authUrl:config?'/api/roblox-auth?mode=start&id='+id:null,authorized:!!session,official,retryable:false});}if([401,403].includes(e.status))return unavailable('restricted','Restricted or authentication required for this Roblox data.');if(e.status===404||e.status===410)return unavailable('unavailable','Roblox does not expose this endpoint or record.');if(e.status===400)return unavailable('unavailable','Roblox rejected this data request.');return unavailable(e.status===429?'rate_limited':'temporary',e.status===429?'Roblox rate limit reached. Try again later.':'Provider temporarily unavailable. Try again later.',true);}
}
