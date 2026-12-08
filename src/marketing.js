'use strict';
const formats={feed:'Instagram Feed',story:'Stories',whatsapp:'WhatsApp',reels:'Reels',guide:'Guia'};
const objectives={sales:'Vendas',engagement:'Engajamento',prospecting:'Prospecção',education:'Aprendizado'};
const fields=['marca','produto','preco','contato'];
function val(f,k,max,required=false){const s=(f.get(k)||'').trim();if(s.length>max||required&&!s)throw Error('Invalid '+k);return s;}
function safeAsset(s){if(!s)return '';try{const u=new URL(s);if(u.protocol!=='https:'||u.username||u.password||s.length>1000||/\s/.test(s))return '';return u.href;}catch{return '';}}
function parseMaterial(f){
 const title=val(f,'title',120,true),format=f.get('format'),objective=f.get('objective'),occasion=val(f,'occasion',80,true),headline=val(f,'headline',140),body=val(f,'body',4000,true),raw=val(f,'asset_url',1000),asset_url=safeAsset(raw);
 if(!Object.hasOwn(formats,format)||!Object.hasOwn(objectives,objective)||raw&&!asset_url)throw Error('Invalid material');
 return {title,format,objective,occasion,headline,body,asset_url,published:f.get('published')==='yes'};
}
function personalize(template,values){return String(template??'').replace(/\{(marca|produto|preco|contato)\}/g,(m,k)=>typeof values[k]==='string'&&values[k].trim()?values[k].trim():m);}
function filterMaterials(rows,q={}){return rows.filter(r=>r.published===true&&(!q.format||r.format===q.format)&&(!q.objective||r.objective===q.objective)&&(!q.occasion||r.occasion===q.occasion));}
module.exports={formats,objectives,fields,safeAsset,parseMaterial,personalize,filterMaterials};
