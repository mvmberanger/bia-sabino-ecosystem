'use strict';
const fs=require('node:fs'),path=require('node:path');
const plans=['https://pay.cakto.com.br/mmojb8o_1401039','https://pay.cakto.com.br/i86p27r_1432222'];
const tracking=['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id','src','sck','fbclid'];
function checkout(base,query){const url=new URL(base);for(const key of tracking){const val=query.get(key);if(val&&val.length<=500)url.searchParams.set(key,val)}return url.href.replace(/&/g,'&amp;').replace(/"/g,'&quot;')}
// MVB TRACK (opcional): com MVB_TRACK_KEY definida, a página carrega o SDK, conta visitantes ao vivo e passa o
// identificador da sessão ao checkout da Cakto sem sobrescrever src/sck existentes. Sem a chave, nada muda.
function mvbTrack(opts={}){const key=String(opts.key??'').trim().toLowerCase();if(!/^[a-f0-9]{32}$/.test(key))return null;let origin;try{const u=new URL(opts.origin||'https://track.mvbglobal.site');if(u.protocol!=='https:')return null;origin=u.origin}catch{return null}
 return{csp:'; script-src '+origin+'; connect-src '+origin,tag:'<script defer src="'+origin+'/sdk/v1/mvb.js" data-mvb-key="'+key+'" data-mvb-endpoint="'+origin+'/api/t/collect" data-mvb-auto-decorate="pay.cakto.com.br"></script>'}}
function createSalesV2(root,opts={}){const mvb=mvbTrack(opts.mvb);return (req,res,pathname,enabled=false)=>{
 const page=pathname==='/v2'||pathname==='/v2/';const match=/^\/sales-v2\/(photo-(?:0[1-9]|1[0-4])\.webp)$/.exec(pathname);if(!page&&!match)return false;
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD','Cache-Control':'no-store'});res.end();return true}
 const headers={'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"+(mvb&&page?mvb.csp:'')};
 try{let body=fs.readFileSync(path.join(root,page?'index.html':match[1]));if(page&&enabled===true){let n=0;const query=new URL(req.url,'http://localhost').searchParams;const html=body.toString('utf8').replace(/<div class="preview">[^<]*<\/div>/,'').replace(/<button class="btn disabled" disabled="">Checkout pendente de validação<\/button>/g,()=>'<a class="btn"'+(mvb?' data-mvb-event="InitiateCheckout" data-mvb-cta="'+(n===0?'plano-academy':'plano-pro')+'"':'')+' href="'+checkout(plans[n++],query)+'">Quero este plano →</a>').replace('Especial de Natal · Prévia da página V2','Especial de Natal');if(n!==2)throw Error('Incomplete checkout template');body=Buffer.from(html)}
 if(page&&mvb){const html=body.toString('utf8').replace('</head>',mvb.tag+'</head>').replace(/<a class="btn" href="#planos">/g,'<a class="btn" data-mvb-event="CTAClicked" data-mvb-cta="ver-planos" href="#planos">');body=Buffer.from(html)}
 res.writeHead(200,{...headers,'Content-Type':page?'text/html; charset=utf-8':'image/webp','Cache-Control':page?'no-store':'public, max-age=86400','Content-Length':body.length});res.end(req.method==='HEAD'?undefined:body);
 }catch{res.writeHead(page?503:404,{...headers,'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'});res.end(req.method==='HEAD'?undefined:'Página indisponível.')}return true;
}}
module.exports={createSalesV2};
