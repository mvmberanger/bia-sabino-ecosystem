'use strict';
const {scaled,fmt}=require('./pro-math');
const {date}=require('./pro-orders');
const {safeAsset}=require('./marketing');
function parseReference(f){
 const val=(k,max,required=true)=>{const v=(f.get(k)||'').trim();if(v.length>max||required&&!v)throw Error('Invalid '+k);return v;};
 const kind=val('kind',20),unit=val('unit',2);
 if(!['ingredient','packaging'].includes(kind)||!['g','ml','un'].includes(unit))throw Error('Invalid unit or kind');
 const qty=scaled(val('pack_qty',20),3),price=scaled(val('pack_price',20),4);
 if(qty<1n||qty>1000000000n||price>10000000000n)throw Error('Invalid price or quantity');
 const raw=val('source_url',1000,false),source_url=safeAsset(raw);if(raw&&!source_url)throw Error('Invalid URL');
 return {name:val('name',120),kind,unit,region:val('region',120),source:val('source',160),observed_on:date(f.get('observed_on')),pack_qty:fmt(qty,3),pack_price:fmt(price,4),source_url,published:f.get('published')==='yes'};
}
function matchReference(i,rows){
 const norm=s=>String(s??'').trim().toLocaleLowerCase('pt-BR');
 const matches=rows.filter(r=>r.published===true&&norm(r.name)===norm(i.name)&&r.kind===i.kind&&r.unit===i.unit);return matches.length===1?matches[0]:null;
}
module.exports={parseReference,matchReference};
