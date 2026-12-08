'use strict';
const API='https://api.cakto.com.br/public_api/';
const TARGET='https://gntgpottpdtyrrytpaon.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function identifier(v){if(typeof v!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(v))throw Error('Invalid identifier');return v;}
const statuses=new Set(['waiting_payment','processing','authorized','paid','partially_paid','scheduled','retrying','refund_requested','in_settlement','refunded','refused','blocked','chargedback','prechargeback','in_protest','acquirer_error','canceled','MED']);
function normalizeOrder(d,id){if(!d||d.id!==id||!statuses.has(d.status)||!['main','orderbump','upsell','downsell'].includes(d.offer_type))throw Error('Unexpected order response');const amount=String(d.amount??'');if(!/^\d{1,12}(\.\d{1,2})?$/.test(amount)||!/^[A-Z]{3}$/.test(d.currency||''))throw Error('Invalid money');return {id,status:d.status,product_id:identifier(d.product?.id),offer_type:d.offer_type,amount,currency:d.currency,review:d.type!=='unique'||!!d.subscription||!!d.smart_installment?'special_payment':'manual_review'};}

const offerCandidates=[
 {label:'Especial de Natal — Academy',id:'mmojb8o',product:'cbcd50e8-9c3a-4ec4-83aa-0f9e27692b3c'},
 {label:'Especial de Natal + Confeitaria PRO',id:'i86p27r',product:'a4dde873-f550-4c13-adf6-ca5d0e05ed83'}
];
function normalizeOffer(d,id,product){
 if(!d||d.id!==id||d.product!==product||typeof d.name!=='string'||d.name.length>255)throw Error('Offer identity mismatch');
 const price=String(d.price??'');if(!/^\d{1,10}(\.\d{1,2})?$/.test(price)||!['BRL','USD','EUR','MXN','PEN','CLP','COP','ARS','BOB','UYU'].includes(d.currency)||!['unique','subscription'].includes(d.type)||!['active','disabled','deleted'].includes(d.status))throw Error('Unexpected offer terms');
 const units={day:'dia(s)',week:'semana(s)',month:'mês(es)',year:'ano(s)'};
 const duration=d.intervalType==='lifetime'?'Vitalício':Object.hasOwn(units,d.intervalType)&&Number.isSafeInteger(d.interval)&&d.interval>0?d.interval+' '+units[d.intervalType]:'Não informado';
 return {id,product,name:d.name,price:Number(price).toFixed(2),currency:d.currency,status:d.status,type:d.type,duration,smart_installment:d.smart_installment?!!(d.smart_installment.recovery?.enabled||d.smart_installment.checkout_option?.enabled):null};
}

function createReconciliation(config,fetcher=fetch,now=()=>Date.now()){
 if(config.url!==TARGET||!/^sb_publishable_[\w-]+$/.test(config.key||''))throw Error('Invalid project');
 const ready=!!config.clientId&&!!config.clientSecret;
 let cached=null,pending=null;
 async function request(url,options){const r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Upstream unavailable');return r.json();}
 async function db(token,path,options={}){if(!token)throw Error('Missing session');return request(TARGET+'/rest/v1/'+path,{method:options.method||'GET',headers:{apikey:config.key,Authorization:'Bearer '+token,Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{}),...(options.prefer?{Prefer:options.prefer}:{})},body:options.body?JSON.stringify(options.body):undefined});}
 async function gate(token){if(await db(token,'rpc/admin_session_is_current',{method:'POST',body:{}})!==true)throw Error('Admin session denied');}
 async function bearer(){if(!ready)throw Error('Cakto not configured');if(cached&&cached.until>now())return cached.token;if(!pending){pending=(async()=>{const data=await request(API+'token/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'client_id='+encodeURIComponent(config.clientId)+'&client_secret='+encodeURIComponent(config.clientSecret)});if(typeof data.access_token!=='string'||!data.access_token||!Number.isFinite(data.expires_in)||data.expires_in<=0)throw Error('Invalid token response');cached={token:data.access_token,until:now()+Math.max(0,data.expires_in*1000-60000)};return cached.token;})();}try{return await pending;}finally{pending=null;}}
 async function mappings(token){await gate(token);const rows=await db(token,'cakto_product_mapping?select=external_product_id,product_id,enabled,catalog_products(name,slug,active)&order=external_product_id.asc,product_id.asc&limit=500');if(!Array.isArray(rows)||rows.length>=500)throw Error('Mapping unavailable');return rows;}
 async function save(token,f){await gate(token);const external_product_id=identifier(f.get('external_product_id')),product_id=f.get('product_id'),action=f.get('mapping_action');if(!UUID.test(product_id||'')||!['enable','disable'].includes(action)||f.get('confirm')!=='yes')throw Error('Invalid mapping');const rows=action==='enable'?await db(token,'cakto_product_mapping?on_conflict=external_product_id,product_id',{method:'POST',body:{external_product_id,product_id,enabled:true},prefer:'resolution=ignore-duplicates,return=representation'}):[];if(!Array.isArray(rows))throw Error('Mapping unavailable');if(rows.length===0){const changed=await db(token,'cakto_product_mapping?external_product_id=eq.'+external_product_id+'&product_id=eq.'+product_id,{method:'PATCH',body:{enabled:action==='enable'},prefer:'return=representation'});if(!Array.isArray(changed)||changed.length!==1)throw Error('Mapping not confirmed');} }
 async function lookup(token,id){await gate(token);identifier(id);const b=await bearer();return normalizeOrder(await request(API+'orders/'+id+'/',{method:'GET',headers:{Authorization:'Bearer '+b,Accept:'application/json'}}),id);}
 async function inspectOffers(token){await gate(token);const b=await bearer();return Promise.all(offerCandidates.map(async candidate=>{try{const d=await request(API+'offers/'+candidate.id+'/',{method:'GET',headers:{Authorization:'Bearer '+b,Accept:'application/json'}});return {...candidate,offer:normalizeOffer(d,candidate.id,candidate.product)};}catch{return {...candidate,offer:null};}}));}
 return {ready,mappings,save,lookup,inspectOffers};
}
module.exports={createReconciliation,normalizeOrder,normalizeOffer};
