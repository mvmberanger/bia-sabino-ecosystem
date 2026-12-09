'use strict';
const fs=require('node:fs'),path=require('node:path');
const assetTypes=Object.freeze({'index.html':'text/html; charset=utf-8','oferta.css':'text/css; charset=utf-8','oferta.js':'text/javascript; charset=utf-8','logo.webp':'image/webp','bia.webp':'image/webp','brownietone.webp':'image/webp','chocotone.webp':'image/webp','maracuja.webp':'image/webp','poster.webp':'image/webp','preco.webp':'image/webp','compras.webp':'image/webp','encomendas.webp':'image/webp','pdf.webp':'image/webp','previa.mp4':'video/mp4','previa.vtt':'text/vtt; charset=utf-8'});
function createSalesV1(root){
 const prefix='/sales-v1/';
 return (req,res,pathname)=>{
  const name=pathname==='/oferta-v1'?'index.html':pathname.startsWith(prefix)?pathname.slice(prefix.length):'';
  if(!Object.hasOwn(assetTypes,name)||pathname===prefix+'index.html')return false;
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD','Cache-Control':'no-store'});res.end();return true;}
  const headers={'Content-Type':assetTypes[name],'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
  try{
   if(name==='index.html'&&!Object.keys(assetTypes).every(n=>fs.statSync(path.join(root,n),{throwIfNoEntry:false})?.isFile()))throw Error('Preview incomplete');
   const body=fs.readFileSync(path.join(root,name));
   if(name==='previa.mp4'){
    headers['Accept-Ranges']='bytes';const range=req.headers?.range;
    if(range){
     const m=/^bytes=(\d*)-(\d*)$/.exec(range);let a,b;
     if(m&&(m[1]||m[2])){if(m[1]){a=Number(m[1]);b=m[2]?Math.min(Number(m[2]),body.length-1):body.length-1;}else{a=Math.max(0,body.length-Number(m[2]));b=body.length-1;}}
     if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||a>=body.length||b<a){res.writeHead(416,{...headers,'Content-Range':'bytes */'+body.length});res.end();return true;}
     const part=body.subarray(a,b+1);res.writeHead(206,{...headers,'Content-Range':'bytes '+a+'-'+b+'/'+body.length,'Content-Length':part.length});res.end(req.method==='HEAD'?undefined:part);return true;
    }
   }
   res.writeHead(200,{...headers,'Content-Length':body.length});res.end(req.method==='HEAD'?undefined:body);
  }catch{res.writeHead(name==='index.html'?503:404,{...headers,'Content-Type':'text/plain; charset=utf-8'});res.end(req.method==='HEAD'?undefined:'Prévia comercial indisponível.');}
  return true;
 };
}
module.exports={createSalesV1,assetTypes};
