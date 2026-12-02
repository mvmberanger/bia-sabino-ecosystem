const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const files = new Map([['/',['index.html','text/html; charset=utf-8']],['/index.html',['index.html','text/html; charset=utf-8']],['/assets/logo.webp',['assets/logo.webp','image/webp']],['/assets/bia.webp',['assets/bia.webp','image/webp']],['/favicon.ico',['assets/logo.webp','image/webp']]]);
const server = http.createServer((req,res)=>{
 const url = new URL(req.url,'http://localhost');
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});return res.end();}
 const entry=files.get(url.pathname);
 if(!entry){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});return res.end('Página não encontrada.');}
 const [file,type]=entry;
 const body=fs.readFileSync(path.join(__dirname,'public',file));
 res.writeHead(200,{'Content-Type':type,'Content-Length':body.length,'Cache-Control':type.startsWith('image/')?'public, max-age=86400':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"});
 res.end(req.method==='HEAD'?undefined:body);
});
server.listen(Number(process.env.PORT ?? 3000),'0.0.0.0',()=>console.log('Listening on :'+server.address().port));
