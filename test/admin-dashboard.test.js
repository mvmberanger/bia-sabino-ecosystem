const test=require('node:test');const assert=require('node:assert/strict');const http=require('node:http');
const {createAuthRoutes}=require('../src/auth-routes');
const {createAuth}=require('../src/auth');
const origin='https://biasabino.mvbglobal.site';
const identity={id:'11111111-1111-4111-8111-111111111111',admin:true,adminReady:true};
async function visit(t,session,catalog,path='/admin'){
 let calls=0;const handler=createAuthRoutes({origin,auth:{catalog:async()=>{calls++;return catalog();}},sessions:{resume:async()=>session?{identity:session,state:{access:'test'}}:null}});
 const server=http.createServer(async(req,res)=>{if(!await handler(req,res,new URL(req.url,'http://localhost').pathname)){res.writeHead(404);res.end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const res=await fetch('http://127.0.0.1:'+server.address().port+path,{redirect:'manual'});return {status:res.status,body:await res.text(),calls,headers:res.headers};
}
test('dashboard displays actual catalog and honestly labels pending data',async t=>{const r=await visit(t,identity,()=>[{slug:'especial-de-natal',name:'Especial de Natal',active:true}]);assert.equal(r.status,200);assert.match(r.body,/Central administrativa/);assert.match(r.body,/Especial de Natal/);assert.match(r.body,/Não integrado/);assert.match(r.body,/Em desenvolvimento/);assert.equal(r.calls,1);assert.equal(r.headers.get('cache-control'),'no-store')});
test('dashboard remains useful when catalog is unavailable',async t=>{const r=await visit(t,identity,()=>{throw Error('offline')});assert.equal(r.status,200);assert.match(r.body,/Catálogo indisponível/)});
test('catalog is not fetched without admin MFA',async t=>{for(const [s,status] of [[null,303],[{admin:false},403],[{admin:true,adminReady:false},303]]){const r=await visit(t,s,()=>[]);assert.equal(r.status,status);assert.equal(r.calls,0)}});
test('products page escapes untrusted names',async t=>{const r=await visit(t,identity,()=>[{name:'<script>bad</script>',slug:'test',active:true}],'/admin/produtos');assert.equal(r.status,200);assert.match(r.body,/&lt;script&gt;bad/);assert.doesNotMatch(r.body,/<script>bad/)});
test('catalog query uses user token and active catalog policy',async()=>{const token='e30.'+Buffer.from(JSON.stringify({sub:identity.id,exp:Math.floor(Date.now()/1000)+600})).toString('base64url')+'.sig';const auth=createAuth({url:'https://gntgpottpdtyrrytpaon.supabase.co',key:'sb_publishable_test'},async(url,opts)=>{assert.match(url,/catalog_products\?select=slug,name,active/);assert.equal(opts.headers.Authorization,'Bearer '+token);return Response.json([{slug:'especial-de-natal',name:'Especial de Natal',active:true}])});assert.equal((await auth.catalog(token)).length,1)});
