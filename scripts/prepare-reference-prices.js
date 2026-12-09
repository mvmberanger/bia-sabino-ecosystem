'use strict';
const fs=require('node:fs');
const {parseReference}=require('../src/pro-price-reference');
const {date}=require('../src/pro-orders');
const keys=['name','kind','unit','region','source','source_url','observed_on','pack_qty','pack_price'];
function todaySP(){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=k=>parts.find(p=>p.type===k).value;return get('year')+'-'+get('month')+'-'+get('day');}
function prepare(rows,today=todaySP()){
 date(today);if(!Array.isArray(rows)||rows.length<1||rows.length>999)throw Error('Expected JSON array of 1–999 rows');
 const seen=new Set();
 return rows.map((row,index)=>{
  try{
   if(!row||typeof row!=='object'||Array.isArray(row))throw Error('Expected object');
   const f=new URLSearchParams();
   for(const k of keys){const v=row[k]??(k==='source_url'?'':null);if(typeof v!=='string'&&!( ['pack_qty','pack_price'].includes(k)&&typeof v==='number'&&Number.isFinite(v)))throw Error('Invalid '+k);const s=String(v);if(/[\x00-\x1f\x7f]/.test(s))throw Error('Control characters in '+k);f.set(k,s);}
   const r=parseReference(f);
   if(r.observed_on<'2000-01-01'||r.observed_on>'2100-12-31'||r.observed_on>today)throw Error('Observation outside allowed date range');
   const key=JSON.stringify([r.name.trim().toLocaleLowerCase('pt-BR'),r.kind,r.unit]);if(seen.has(key))throw Error('Duplicate reference key');seen.add(key);
   return {...r,published:false};
  }catch(e){throw Error('Row '+(index+1)+': '+e.message);}
 });
}
function quote(s){return "'"+String(s).replace(/'/g,"''")+"'";}
function renderSql(rows){
 // Revalidate to make exported SQL safe even when called directly.
 const checked=prepare(rows);
 const values=checked.map(r=>'('+keys.map(k=>['pack_qty','pack_price'].includes(k)?r[k]:quote(r[k])).join(',')+',false)').join(',\n');
 return '-- REVIEW REQUIRED: draft market references, no automatic publication.\n-- Only project gntgpottpdtyrrytpaon. Existing references will not be changed.\nbegin;\nset local standard_conforming_strings=on;\ninsert into public.official_price_references ('+keys.join(',')+',published) values\n'+values+'\non conflict do nothing;\n-- Abort rather than exceed the current catalog read limit.\ndo $$ begin if (select count(*) from public.official_price_references)>=1000 then raise exception \'Reference catalog limit exceeded\'; end if; end $$;\ncommit;\nselect count(*) as references_total,count(*) filter(where not published) as drafts_total from public.official_price_references;\n';
}
if(require.main===module){
 try{if(process.argv.length!==3)throw Error('Usage: node scripts/prepare-reference-prices.js referencias.json');const p=process.argv[2];if(fs.statSync(p).size>5*1024*1024)throw Error('Input exceeds 5 MB');const input=JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));process.stdout.write(renderSql(prepare(input)));}catch(e){process.stderr.write(e.message+'\n');process.exitCode=1;}
}
module.exports={prepare,renderSql};
