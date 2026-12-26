// Supabase PostgREST only; this file is imported by server API routes, never src/.
export function archiveConfig(env=process.env){
 const url=env.BLOXRANK_SUPABASE_URL,key=env.BLOXRANK_SUPABASE_KEY;
 let host;try{host=new URL(url);}catch{return null;}
 if(host.protocol!=='https:'||! /^[a-z0-9-]+\.supabase\.co$/.test(host.hostname)||host.username||host.password||host.port||host.pathname!=='/'||host.search||host.hash||typeof key!=='string'||key.length<20)return null;
 return {url:host.origin,key,enabled:env.BLOXRANK_INDEXER_ENABLED==='true',cronReady:typeof env.CRON_SECRET==='string'&&env.CRON_SECRET.length>=16};
}
export async function archiveRPC(config,method,args,fetcher=fetch){
 if(!config||!['br43_write','br43_read','br50_market','br50_workspace','br50_alerts','br50_ai_claim','br51_ai','br55_market','br55_journal','br55_daily_feed'].includes(method))throw Error('Archive not configured');
 const headers={'Content-Type':'application/json',Accept:'application/json',apikey:config.key};
 if(config.key.startsWith('eyJ'))headers.Authorization='Bearer '+config.key;
 const r=await fetcher(config.url+'/rest/v1/rpc/'+method,{method:'POST',headers,body:JSON.stringify(args),redirect:'error',signal:AbortSignal.timeout(5000)});
 if(!r.ok){
  const detail=await r.json().catch(()=>null),e=Error('Archive database unavailable');
  e.invalidMode=detail?.code==='P0001'&&detail?.message==='Invalid archive read';
  throw e;
 }
 return r.json();
}
export const archiveWriter=(config,token)=>(op,data={})=>archiveRPC(config,'br43_write',{p_op:op,p_token:token,p_data:data});
