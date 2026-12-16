const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {createAuth}=require('./src/auth');
const {createRecovery}=require('./src/recovery');
const {createAuthRoutes}=require('./src/auth-routes');
const {createSessions}=require('./src/sessions');
const {createAdminRead}=require('./src/admin-read');
const {createAdminAccess}=require('./src/admin-access');
const {createAcademy}=require('./src/academy');
const {createPro}=require('./src/pro');
const {createReconciliation}=require('./src/cakto-reconcile');
const {createCaktoTest}=require('./src/cakto-test');
const {createLiveDelivery}=require('./src/cakto-live');
const {offerPage}=require('./src/sales-preview');
const {createSalesV1}=require('./src/sales-v1');
const {createSalesV22}=require('./src/sales-v22');
const {createSalesV2}=require('./src/sales-v2');
const handleSalesV22=createSalesV22(path.join(__dirname,'public','sales-v22'));
const handleSalesV2=createSalesV2(path.join(__dirname,'public','sales-v2'));
const handleSalesV1=createSalesV1(path.join(__dirname,'public','sales-v1'));
const caktoTest=createCaktoTest({url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SECRET_KEY,secret:process.env.CAKTO_WEBHOOK_SECRET});
const liveDelivery=createLiveDelivery({enabled:process.env.CAKTO_LIVE_ENABLED==='true'&&process.env.AUTH_RECOVERY_ENABLED==='true',url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SECRET_KEY,secret:process.env.CAKTO_LIVE_WEBHOOK_SECRET,clientId:process.env.CAKTO_CLIENT_ID,clientSecret:process.env.CAKTO_CLIENT_SECRET});
const origin=process.env.APP_ORIGIN;
let auth=null,sessions=null,adminRead=null,adminAccess=null,academy=null,pro=null,reconciliation=null,recovery=null;
if(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY && origin){
 const parsed=new URL(origin);
 if(parsed.protocol!=='https:'||parsed.origin!==origin)throw Error('APP_ORIGIN must be an HTTPS origin without trailing slash');
 auth=createAuth({url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY,origin});
 sessions=createSessions(auth,process.env.SESSION_SECRET);
 recovery=createRecovery({url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY,enabled:process.env.AUTH_RECOVERY_ENABLED==='true',auth});
 reconciliation=createReconciliation({url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY,clientId:process.env.CAKTO_CLIENT_ID,clientSecret:process.env.CAKTO_CLIENT_SECRET});
 pro=createPro({url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY});
 academy=createAcademy({url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY,secret:process.env.SUPABASE_SECRET_KEY});
 adminAccess=createAdminAccess({url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY});
 adminRead=createAdminRead({url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY,secret:process.env.SUPABASE_SECRET_KEY});
}
const handleAuth=createAuthRoutes({origin,auth,sessions,adminRead,adminAccess,academy,pro,reconciliation,recovery});
const files = new Map([['/',['index.html','text/html; charset=utf-8']],['/index.html',['index.html','text/html; charset=utf-8']],['/assets/logo.webp',['assets/logo.webp','image/webp']],['/assets/bia.webp',['assets/bia.webp','image/webp']],['/assets/marketing-editor.js',['assets/marketing-editor.js','text/javascript; charset=utf-8']],['/assets/catalog-export.js',['assets/catalog-export.js','text/javascript; charset=utf-8']],['/favicon.ico',['assets/logo.webp','image/webp']]]);
const server = http.createServer(async(req,res)=>{
 const url = new URL(req.url,'http://localhost');
 if(handleSalesV1(req,res,url.pathname))return;
 if(handleSalesV22(req,res,url.pathname,liveDelivery.ready&&process.env.SALES_CHECKOUT_ENABLED==='true'))return;
 if(handleSalesV2(req,res,url.pathname,liveDelivery.ready&&process.env.SALES_CHECKOUT_ENABLED==='true'))return;
 if(url.pathname==='/oferta'){offerPage(req,res,liveDelivery.ready&&process.env.SALES_CHECKOUT_ENABLED==='true');return;}
 if(url.pathname==='/webhooks/cakto/live'){await liveDelivery.handle(req,res);return;}
 if(url.pathname==='/webhooks/cakto'){await caktoTest(req,res);return;}
 if(await handleAuth(req,res,url.pathname))return;
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});return res.end();}
 const entry=files.get(url.pathname);
 if(!entry){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Página não encontrada.');}
 const [file,type]=entry;
 const body=fs.readFileSync(path.join(__dirname,'public',file));
 res.writeHead(200,{'Content-Type':type,'Content-Length':body.length,'Cache-Control':type.startsWith('image/')?'public, max-age=86400':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"});
 res.end(req.method==='HEAD'?undefined:body);
});
server.listen(Number(process.env.PORT ?? 3000),'0.0.0.0',()=>console.log('Listening on :'+server.address().port));
if(liveDelivery.ready){const timer=setInterval(()=>{void liveDelivery.tick();},5000);timer.unref();}
