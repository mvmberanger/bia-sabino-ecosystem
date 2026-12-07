'use strict';
const TARGET='https://gntgpottpdtyrrytpaon.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validId(value){return typeof value==='string'&&UUID.test(value);}
function parseAccessChange(fields,now=Date.now()){
 const user=fields.get('user_id'),product=fields.get('product_id'),action=fields.get('action'),expiry=fields.get('expiry')||'';
 if(!validId(user)||!validId(product)||!['grant','revoke'].includes(action)||fields.get('confirm')!=='yes')throw Error('Invalid access request');
 let end=null;
 if(expiry){if(action!=='grant'||!/^\d{4}-\d{2}-\d{2}$/.test(expiry))throw Error('Invalid date');const check=new Date(expiry+'T00:00:00Z');if(!Number.isFinite(check.getTime())||check.toISOString().slice(0,10)!==expiry)throw Error('Invalid date');const date=new Date(expiry+'T23:59:59.999-03:00');if(!Number.isFinite(date.getTime())||date.getTime()<=now)throw Error('Invalid expiration');end=date.toISOString();}
 return {p_user_id:user,p_product_id:product,p_action:action,p_expires_at:end};
}
function createAdminAccess(config,fetcher=fetch){
 if(config.url!==TARGET||!/^sb_publishable_[\w-]+$/.test(config.key||''))throw Error('Invalid configuration');
 async function rpc(name,token,body){if(typeof token!=='string'||!token)throw Error('Missing session');const r=await fetcher(config.url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:config.key,Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Access operation unavailable');return r.json();}
 async function snapshot(token,user){if(!validId(user))throw Error('Invalid account');const data=await rpc('admin_access_snapshot',token,{p_user_id:user});if(data?.user_id!==user||!Array.isArray(data.products))throw Error('Invalid access response');return data;}
 async function change(token,fields){const result=await rpc('admin_change_access',token,parseAccessChange(fields));if(!['changed','unchanged'].includes(result))throw Error('Invalid change response');return result;}
 return {snapshot,change};
}
module.exports={createAdminAccess,parseAccessChange};
