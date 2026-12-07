'use strict';
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
const {parseCookie,clearCookie}=require('./auth');
const COOKIE='__Host-bia_session';
const AAD=Buffer.from('bia-sabino:session:v2');
const STUDENT=30*86400, ADMIN=8*3600;
function expiry(token){try{return Number(JSON.parse(Buffer.from(token.split('.')[1],'base64url')).exp)||0;}catch{return 0;}}
function createSessions(auth,secret,now=()=>Math.floor(Date.now()/1000)){
 if(typeof secret!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(secret))throw Error('SESSION_SECRET must be a 32-byte base64url key');
 const key=Buffer.from(secret,'base64url');if(key.length!==32||key.toString('base64url')!==secret)throw Error('invalid SESSION_SECRET');
 const inflight=new Map();
 function seal(state){const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(AAD);const body=Buffer.concat([cipher.update(JSON.stringify(state),'utf8'),cipher.final()]);const value=Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64url');if(value.length>3800)throw Error('session cookie too large');return COOKIE+'='+value+'; Path=/; Max-Age='+Math.max(0,state.until-now())+'; HttpOnly; Secure; SameSite=Strict';}
 function open(header){try{const value=parseCookie(header);if(!/^[A-Za-z0-9_-]{40,3800}$/.test(value))return null;const raw=Buffer.from(value,'base64url');if(raw.toString('base64url')!==value)return null;const d=createDecipheriv('aes-256-gcm',key,raw.subarray(0,12));d.setAAD(AAD);d.setAuthTag(raw.subarray(12,28));const s=JSON.parse(Buffer.concat([d.update(raw.subarray(28)),d.final()]).toString('utf8'));if(s.until<=now()||!Number.isSafeInteger(s.until)||typeof s.admin!=='boolean'||typeof s.id!=='string'||typeof s.access!=='string'||typeof s.refresh!=='string')return null;return s;}catch{return null;}}
 function apply(s,pair){if(typeof pair?.access_token!=='string'||typeof pair.refresh_token!=='string'||!pair.refresh_token||expiry(pair.access_token)<=now())throw Error('invalid token pair');return {...s,access:pair.access_token,refresh:pair.refresh_token};}
 async function start(pair){const identity=await auth.session(pair.access_token);if(!identity)return null;const state=apply({id:identity.id,admin:identity.admin,until:now()+(identity.admin?ADMIN:STUDENT)},pair);return {state,identity,cookie:seal(state)};}
 async function rotate(refresh){let pending=inflight.get(refresh);if(!pending){pending=Promise.resolve().then(()=>auth.refresh(refresh));inflight.set(refresh,pending);pending.finally(()=>{if(inflight.get(refresh)===pending)inflight.delete(refresh);}).catch(()=>{});}return pending;}
 async function resume(header){let state=open(header);if(!state)return null;let cookie;if(expiry(state.access)<=now()+30){const pair=await rotate(state.refresh);if(!pair)return null;state=apply(state,pair);cookie=seal(state);}const identity=await auth.session(state.access);if(!identity||identity.id!==state.id||identity.admin!==state.admin||state.until<=now())return null;return {state,identity,cookie};}
 async function upgrade(current,pair){const state=apply(current.state,pair);const identity=await auth.session(state.access);if(!identity?.adminReady||identity.id!==state.id||!state.admin||state.until<=now())return null;return {state,identity,cookie:seal(state)};}
 async function end(header){const state=open(header);if(state){let token=state.access;if(expiry(token)<=now()){const pair=await rotate(state.refresh);token=pair?.access_token;}if(token)await auth.logout(token);}return clearCookie();}
 return {start,resume,upgrade,end};
}
module.exports={createSessions};
