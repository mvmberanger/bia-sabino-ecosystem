const test = require('node:test');
const assert = require('node:assert/strict');
const { createAuth, sessionCookie, parseCookie, validOrigin } = require('../src/auth');
const uid='11111111-1111-4111-8111-111111111111';
const token=(aal,exp=Math.floor(Date.now()/1000)+600)=>['e30',Buffer.from(JSON.stringify({sub:uid,aal,exp})).toString('base64url'),'sig'].join('.');
const config={url:'https://gntgpottpdtyrrytpaon.supabase.co',key:'sb_publishable_test',origin:'https://preview.example.com'};
function mock({admin=true,confirmed=true,invalid=false,factors=[{id:uid,status:'verified',factor_type:'totp'}],failRoles=false,gate=true}={}) {return async (url,opts)=>{
 const p=new URL(url).pathname;
 assert.equal(opts.headers.apikey,config.key);
 if(p.endsWith('/user'))return Response.json(invalid?{}:{id:uid,email_confirmed_at:confirmed?'2026-12-07':null,factors},{status:invalid?401:200});
 if(p.endsWith('/platform_admins'))return Response.json(failRoles?{}:admin?[{user_id:uid}]:[],{status:failRoles?500:200});
 if(p.endsWith('/admin_session_is_current'))return Response.json(gate);
 if(p.endsWith('/token'))return Response.json({access_token:token('aal1'),refresh_token:'refresh-one'});
 if(p.endsWith('/challenge'))return Response.json({id:uid});
 if(p.endsWith('/verify'))return Response.json({access_token:token('aal2'),refresh_token:'refresh-two'});
 if(p.endsWith('/factors'))return Response.json({id:uid,totp:{secret:'ABCDE'}});
 throw Error('unexpected endpoint');
};}
test('no token, expired, invalid, or unconfirmed user cannot authenticate',async()=>{assert.equal(await createAuth(config,mock()).session(''),null);assert.equal(await createAuth(config,mock()).session(token('aal1',1)),null);assert.equal(await createAuth(config,mock({invalid:true})).session(token('aal2')),null);assert.equal(await createAuth(config,mock({confirmed:false})).session(token('aal2')),null)});
test('confirmed administrator with current database session can enter without enrolled factors or aal2; ordinary users cannot elevate',async()=>{assert.equal((await createAuth(config,mock({factors:[]})).session(token('aal1'))).adminReady,true);assert.equal((await createAuth(config,mock({gate:false})).session(token('aal1'))).adminReady,false);assert.equal((await createAuth(config,mock({admin:false})).session(token('aal2'))).adminReady,false);assert.equal((await createAuth(config,mock({factors:[]})).session(token('aal2'))).adminReady,true)});
test('role query failure fails closed',async()=>{await assert.rejects(createAuth(config,mock({failRoles:true})).session(token('aal2')))});
test('login and TOTP verification return only authenticated access token',async()=>{let a=createAuth(config,mock());assert.deepEqual(await a.login('x@example.com','pass'),{access_token:token('aal1'),refresh_token:'refresh-one'});assert.deepEqual(await a.verify(token('aal1'),uid,'123456'),{access_token:token('aal2'),refresh_token:'refresh-two'});assert.deepEqual(await a.refresh('refresh-one'),{access_token:token('aal1'),refresh_token:'refresh-one'});await assert.rejects(a.verify(token('aal1'),'../bad','123456'))});
test('secure cookie and exact origin',()=>{let c=sessionCookie(token('aal1'));assert.match(c,/HttpOnly; Secure; SameSite=Strict/);assert.equal(parseCookie(c),token('aal1'));assert.equal(validOrigin(config.origin,config.origin),true);assert.equal(validOrigin(config.origin+'.evil',config.origin),false);assert.equal(validOrigin(undefined,config.origin),false)});
