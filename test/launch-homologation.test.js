const test=require('node:test'),assert=require('node:assert/strict');
const http=require('node:http');
const {createAuthRoutes}=require('../src/auth-routes');
const {createLiveDelivery}=require('../src/cakto-live');
const origin='https://biasabino.mvbglobal.site',w='11111111-1111-4111-8111-111111111111';
const routes=['/pro','/pro?tab=oficiais','/pro?tab=receitas','/pro?tab=ingredientes','/pro?tab=compras','/pro?tab=estoque','/pro?tab=clientes','/pro?tab=encomendas','/pro?tab=regiao','/pro/precificacao','/pro/marketing','/pro/cardapio','/pro/agenda','/pro/financeiro'];
const data={ingredients:[],recipes:[],lines:[],official:[],calc:{costs:[],shopping:[],total:'0.00',incomplete:[],unpriced:[]},commerce:{customers:[],orders:[],items:[]},planning:{},stock:{today:'2026-12-08',lots:[],operations:[],movements:[]},stockManaged:true};
async function withServer(t,identity,products,fn){
 const calls=[];const finance={orders:[],customers:[],bills:[],cash:[],tasks:[],agenda:[],period:{from:'2026-12-01',to:'2026-12-31',today:'2026-12-08'},summary:{inflow:'0',outflow:'0',net:'0',receivable:'0',payable:'0',canceledReceived:'0'}};
 const pro={workspace:async token=>{assert.equal(token,'student-token');calls.push('workspace');return w;},load:async(token,id,planning)=>({...data,planning,orderCount:0,orderCalc:data.calc}),pricingLoad:async()=>({ingredients:[],recipes:[],quotes:[],references:[]}),financeLoad:async()=>finance,marketingList:async()=>[],mutate:async(token,id,f)=>{assert.equal(token,'student-token');assert.equal(id,w);calls.push(f.get('action'));}};
 const handler=createAuthRoutes({origin,auth:{activeProducts:async()=>products},sessions:{resume:async()=>identity?{identity,state:{access:'student-token'}}:null},pro});
 const server=http.createServer(async(req,res)=>{if(!await handler(req,res,new URL(req.url,'http://localhost').pathname)){res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));try{await fn('http://127.0.0.1:'+server.address().port,calls);}finally{await new Promise(r=>server.close(r));}
}
test('all 14 workspace destinations render with active PRO; unauthorized sessions never load workspace',async t=>{
 for(const [identity,products,status] of [[null,[],303],[{admin:false},['especial-de-natal'],403],[{admin:true,adminReady:false},['confeitaria-pro'],303],[{admin:false},['confeitaria-pro'],200]]){
  await withServer(t,identity,products,async(url,calls)=>{for(const path of routes){const r=await fetch(url+path,{redirect:'manual'});assert.equal(r.status,status,path);assert.equal(r.headers.get('cache-control'),'no-store');if(status===200){assert.match(await r.text(),/Bia Sabino|Confeitaria PRO/);}}if(status!==200)assert.equal(calls.length,0);});
 }
});
test('authorized form retains own module and foreign POST never mutates',async t=>withServer(t,{admin:false},['confeitaria-pro'],async(url,calls)=>{
 for(const [o,status] of [['https://foreign.example',403],[origin,303]]){const r=await fetch(url+'/pro',{method:'POST',redirect:'manual',headers:{origin:o,'content-type':'application/x-www-form-urlencoded'},body:'action=ingredient'});assert.equal(r.status,status);if(status===303)assert.equal(r.headers.get('location'),'/pro?tab=ingredientes&saved=1');}
 assert.equal(calls.filter(c=>c==='ingredient').length,1);
}));
function liveFixture(event,apiStatus){
 const job={order_id:'order1',external_product_id:'product1',external_offer_id:'offer1',offer_type:'main',event,lease_id:w};
 const calls=[];const fetcher=async(url,opts)=>{calls.push({url,opts});if(url.endsWith('/cakto_live_claim'))return Response.json(job);if(url.endsWith('/token/'))return Response.json({access_token:'test-token',expires_in:3600});if(url.endsWith('/orders/order1/'))return Response.json({id:'order1',product:{id:'product1'},offer:{id:'offer1'},offer_type:'main',status:apiStatus,amount:'127.00',currency:'BRL',type:'unique',customer:{email:'student@example.com'}});if(url.endsWith('/cakto_live_apply'))return Response.json({result:apiStatus==='paid'?'already_delivered':'revoked'});if(url.endsWith('/cakto_live_retry'))return Response.json(true);throw Error('unexpected '+url);};
 return {calls,live:createLiveDelivery({enabled:true,url:'https://gntgpottpdtyrrytpaon.supabase.co',key:'sb_secret_fixture',secret:'test-only-secret-long',clientId:'test',clientSecret:'fixture'},fetcher)};
}
test('refund notification with lagging paid API must retry rather than finish as already delivered',async()=>{const {live,calls}=liveFixture('refund','paid');await live.tick();assert.equal(calls.some(c=>c.url.endsWith('/cakto_live_apply')),false);assert.equal(calls.some(c=>c.url.endsWith('/cakto_live_retry')),true);});
test('confirmed refund is sent to the atomic revocation RPC',async()=>{const {live,calls}=liveFixture('refund','refunded');await live.tick();const apply=calls.find(c=>c.url.endsWith('/cakto_live_apply'));assert.ok(apply);assert.equal(JSON.parse(apply.opts.body).p_api.status,'refunded');assert.equal(calls.some(c=>c.url.endsWith('/cakto_live_retry')),false);});
