'use strict';
const {scaled}=require('./pro-math');
const {safeAsset}=require('./marketing');
const validSlug=s=>typeof s==='string'&&s.length>=3&&s.length<=60&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
const validPhone=s=>typeof s==='string'&&/^[1-9][0-9]{7,14}$/.test(s);
const color=s=>typeof s==='string'&&/^#[0-9a-fA-F]{6}$/.test(s);
function val(f,k,max,required=false){const v=(f.get(k)||'').trim();if(v.length>max||required&&!v)throw Error('Invalid '+k);return v;}
function photo(f,k){const raw=val(f,k,1000),url=safeAsset(raw);if(raw&&!url)throw Error('Invalid photo URL');return url;}
function parseMenu(f){
 const slug=val(f,'slug',60,true),name=val(f,'name',120,true),description=val(f,'description',1000),whatsapp=val(f,'whatsapp',30).replace(/[+(). -]/g,''),c=val(f,'color',7,true),logo_url=photo(f,'logo_url'),published=f.get('published')==='yes';
 if(!validSlug(slug)||!color(c)||whatsapp&&!validPhone(whatsapp)||published&&!validPhone(whatsapp))throw Error('Invalid menu');
 return {slug,name,description,whatsapp,color:c,logo_url,published};
}
function parseItem(f){
 const name=val(f,'name',160,true),category=val(f,'category',80,true),description=val(f,'description',1000),price=scaled(val(f,'price',20,true),2),sort=val(f,'sort_order',4,true);
 if(price>100000000n||!/^\d{1,4}$/.test(sort))throw Error('Invalid price/order');
 return {name,category,description,price_minor:Number(price),photo_url:photo(f,'photo_url'),sort_order:Number(sort),visible:f.get('visible')==='yes'};
}
function publicMenu(row){
 if(row===null)return null;
 if(!row||!validSlug(row.slug)||!validPhone(row.whatsapp)||!color(row.color)||typeof row.name!=='string'||!Array.isArray(row.items)||row.items.length>500)throw Error('Invalid public menu');
 const str=(v,max)=>{if(typeof v!=='string'||v.length>max)throw Error('Invalid public field');return v;};
 return {slug:row.slug,name:str(row.name,120),description:str(row.description,1000),whatsapp:row.whatsapp,color:row.color,logo_url:safeAsset(row.logo_url),
 items:row.items.map(i=>{const n=Number(i.price_minor);if(!Number.isSafeInteger(n)||n<0||n>100000000)throw Error('Invalid item price');return {name:str(i.name,160),category:str(i.category,80),description:str(i.description,1000),price_minor:n,photo_url:safeAsset(i.photo_url)};})};
}
function createPublicMenu(config,fetcher=fetch){
 if(config.url!=='https://gntgpottpdtyrrytpaon.supabase.co'||!/^sb_publishable_[\w-]+$/.test(config.key||''))throw Error('Invalid menu config');
 return async slug=>{if(!validSlug(slug))return null;const r=await fetcher(config.url+'/rest/v1/rpc/pro_public_menu',{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({p_slug:slug}),redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Menu unavailable');return publicMenu(await r.json());};
}
module.exports={validSlug,validPhone,parseMenu,parseItem,publicMenu,createPublicMenu};
