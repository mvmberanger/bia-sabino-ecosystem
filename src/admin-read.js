'use strict';
const TARGET='https://gntgpottpdtyrrytpaon.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function createAdminRead(config,fetcher=fetch){
 if(config.url!==TARGET||!/^sb_publishable_[\w-]+$/.test(config.key||''))throw Error('Invalid configuration');
 const ready=/^sb_secret_[\w-]+$/.test(config.secret||'');
 async function request(path,{token,privileged=false,post=false}={}){
  if(privileged&&!ready)throw Error('Admin configuration missing');
  const headers={apikey:privileged?config.secret:config.key,Accept:'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  if(post)headers['Content-Type']='application/json';
  const r=await fetcher(config.url+path,{headers,method:post?'POST':'GET',body:post?'{}':undefined,redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Admin data unavailable');return r.json();
 }
 async function gate(token){if(typeof token!=='string'||!token||await request('/rest/v1/rpc/admin_session_is_current',{token,post:true})!==true)throw Error('Admin session denied');}
 async function accounts(token,page=1){
  if(!ready||!Number.isInteger(page)||page<1||page>10000)throw Error('Invalid admin configuration or page');
  await gate(token);
  const data=await request('/auth/v1/admin/users?page='+page+'&per_page=25',{privileged:true});
  if(!Array.isArray(data?.users)||data.users.length>25||data.users.some(u=>!UUID.test(u.id)))throw Error('Invalid account response');
  const ids=data.users.map(u=>u.id);
  const roles=ids.length?await request('/rest/v1/platform_admins?select=user_id&user_id=in.('+ids.join(',')+')',{privileged:true}):[];
  if(!Array.isArray(roles))throw Error('Invalid role response');
  const admins=new Set(roles.map(r=>r.user_id));
  return {rows:data.users.map(u=>({id:u.id,email:typeof u.email==='string'?u.email:'',confirmed:!!u.email_confirmed_at,admin:admins.has(u.id)})),more:data.users.length===25&&page<10000};
 }
 async function audit(token){await gate(token);const rows=await request('/rest/v1/admin_audit_log?select=actor_id,action,target_user_id,target_product_id,created_at&order=created_at.desc&limit=50',{token});if(!Array.isArray(rows)||rows.length>50)throw Error('Invalid audit response');return rows;}
 async function caktoEvents(token){await gate(token);const rows=await request('/rest/v1/cakto_test_events?select=order_id,event,status,external_product_id,external_offer_id,offer_type,received_at&order=received_at.desc&limit=50',{token});if(!Array.isArray(rows)||rows.length>50)throw Error('Invalid event response');return rows;}
 async function liveJobs(token){await gate(token);const rows=await request('/rest/v1/cakto_live_jobs?select=order_id,external_product_id,external_offer_id,event,state,attempts,outcome,updated_at&order=updated_at.desc&limit=50',{token});if(!Array.isArray(rows)||rows.length>50)throw Error('Invalid queue response');return rows;}
 async function liveRules(token){await gate(token);const rows=await request('/rest/v1/cakto_live_rules?select=external_product_id,external_offer_id,currency,minimum_minor,duration_days,enabled,catalog_products(slug,name,active)&order=external_offer_id.asc,product_id.asc&limit=500',{token});if(!Array.isArray(rows)||rows.length>=500)throw Error('Invalid delivery rules response');return rows;}
 return {accounts,audit,caktoEvents,liveJobs,liveRules};
}
module.exports={createAdminRead};
