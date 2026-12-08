'use strict';
const COOKIE='__Host-bia_session';
const TARGET='https://gntgpottpdtyrrytpaon.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function claims(token){try{if(typeof token!=='string'||token.length>3800||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))return null;const c=JSON.parse(Buffer.from(token.split('.')[1],'base64url'));return Number.isFinite(c.exp)&&c.exp>Date.now()/1000&&UUID.test(c.sub)?c:null;}catch{return null;}}
function sessionCookie(token){const c=claims(token);if(!c)throw Error('invalid token');return COOKIE+'='+token+'; Path=/; Max-Age='+Math.max(0,Math.min(900,Math.floor(c.exp-Date.now()/1000)))+'; HttpOnly; Secure; SameSite=Strict';}
function clearCookie(){return COOKIE+'=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict';}
function parseCookie(header=''){const entries=header.split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));return entries.length===1?entries[0].slice(COOKIE.length+1):'';}
function validOrigin(origin,expected){return typeof origin==='string'&&origin===expected;}
function createAuth(config,fetcher=fetch){
 if(config.url!==TARGET||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.key||''))throw Error('invalid Supabase configuration');
 async function request(path,token,body){const headers={apikey:config.key,Accept:'application/json'};if(token)headers.Authorization='Bearer '+token;if(body!==undefined)headers['Content-Type']='application/json';return fetcher(config.url+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});}
 async function json(path,token,body){const r=await request(path,token,body);if(!r.ok)throw Error('Supabase request failed');return r.json();}
 async function session(token){const c=claims(token);if(!c)return null;const r=await request('/auth/v1/user',token);if([401,403].includes(r.status))return null;if(!r.ok)throw Error('Auth unavailable');const user=await r.json();if(user.id!==c.sub||!user.email_confirmed_at)return null;
 // Claims are used only after Auth has validated this same token. The role lookup uses RLS.
 const rows=await json('/rest/v1/platform_admins?select=user_id&user_id=eq.'+user.id,token);if(!Array.isArray(rows))throw Error('Invalid role response');const admin=rows.some(x=>x.user_id===user.id);
 const factors=Array.isArray(user.factors)?user.factors.filter(f=>UUID.test(f.id)&&f.factor_type==='totp'&&f.status==='verified'):[];
 return {id:user.id,admin,factors,adminReady:admin&&c.aal==='aal2'&&factors.length>0};}
 function acceptedToken(data){if(!claims(data?.access_token)||typeof data.refresh_token!=='string'||!data.refresh_token)throw Error('Invalid session response');return {access_token:data.access_token,refresh_token:data.refresh_token};}
 async function login(email,password){if(typeof email!=='string'||email.length>254||!email.includes('@')||typeof password!=='string'||!password||password.length>1024)throw Error('Invalid credentials');return acceptedToken(await json('/auth/v1/token?grant_type=password',null,{email,password}));}
 async function refresh(refresh_token){const r=await request('/auth/v1/token?grant_type=refresh_token',null,{refresh_token});if([400,401,403].includes(r.status))return null;if(!r.ok)throw Error('Refresh unavailable');return acceptedToken(await r.json());}
 async function enroll(token){return json('/auth/v1/factors',token,{factor_type:'totp'});}
 async function verify(token,id,code){if(!UUID.test(id)||!/^\d{6}$/.test(code))throw Error('Invalid factor or code');const challenge=await json('/auth/v1/factors/'+id+'/challenge',token,{});if(!UUID.test(challenge.id))throw Error('Invalid challenge');return acceptedToken(await json('/auth/v1/factors/'+id+'/verify',token,{challenge_id:challenge.id,code}));}
 async function logout(token){if(claims(token))await request('/auth/v1/logout?scope=local',token,{});}
 async function activeProducts(token){if(!claims(token))return [];const rows=await json('/rest/v1/rpc/my_effective_products_preview',token,{});if(!Array.isArray(rows)||rows.some(r=>!UUID.test(r.product_id||'')||typeof r.slug!=='string'||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(r.slug)))throw Error('Invalid entitlement response');return [...new Set(rows.map(r=>r.slug))];}
 async function myOrders(token){if(!claims(token))throw Error('Invalid session');const rows=await json('/rest/v1/rpc/my_cakto_orders',token,{});if(!Array.isArray(rows)||rows.length>100||rows.some(r=>typeof r.order_id!=='string'||!['paid','refunded','chargedback'].includes(r.status)||!['BRL','USD','EUR'].includes(r.currency)||!Number.isSafeInteger(Number(r.amount_minor))||Number(r.amount_minor)<0||!Array.isArray(r.products)||r.products.some(p=>typeof p!=='string')))throw Error('Invalid order history');return rows;}
 async function catalog(token){if(!claims(token))throw Error('Invalid session');const rows=await json('/rest/v1/catalog_products?select=slug,name,active&active=eq.true&order=name.asc',token);if(!Array.isArray(rows)||rows.some(r=>typeof r.slug!=='string'||typeof r.name!=='string'||r.active!==true))throw Error('Invalid catalog response');return rows;}
 return {session,login,refresh,enroll,verify,logout,activeProducts,catalog,myOrders};
}
module.exports={createAuth,sessionCookie,clearCookie,parseCookie,validOrigin};
