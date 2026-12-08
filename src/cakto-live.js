'use strict';
const {verifySignature}=require('./cakto-test');
const TARGET='https://gntgpottpdtyrrytpaon.supabase.co';
const API='https://api.cakto.com.br/public_api/';
const ID=/^[A-Za-z0-9_-]{1,120}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function liveEvents(payload){
 const event=payload?.event,accepted={purchase_approved:['paid'],refund:['refunded'],chargeback:['chargedback','prechargeback','MED']};
 if(!Object.hasOwn(accepted,event))throw Error('Unsupported event');
 const data=Array.isArray(payload.data)?payload.data:[payload.data];
 if(!data.length||data.length>50)throw Error('Invalid order list');
 return data.map(d=>{if(!accepted[event].includes(d?.status)||!['main','orderbump','upsell','downsell'].includes(d.offer_type)||!ID.test(d.id||'')||!ID.test(d.product?.id||'')||!ID.test(d.offer?.id||''))throw Error('Invalid order');
 return {order_id:d.id,event,external_product_id:d.product.id,external_offer_id:d.offer.id,offer_type:d.offer_type};});
}
function verifiedOrder(d,job,now){
 if(!d||d.id!==job.order_id||d.product?.id!==job.external_product_id||d.offer_type!==job.offer_type||typeof d.status!=='string')throw Error('Order identity mismatch');
 if(d.offer?.id!=null&&d.offer.id!==job.external_offer_id)throw Error('Offer identity mismatch');
 const amount=String(d.amount??'');let minor=null;
 if(/^\d{1,10}(\.\d{1,2})?$/.test(amount)){const [whole,fraction='']=amount.split('.');minor=Number(whole)*100+Number(fraction.padEnd(2,'0'));}
 const email=typeof d.customer?.email==='string'?d.customer.email.trim().toLowerCase():null;
 return {id:d.id,product_id:d.product.id,offer_type:d.offer_type,status:d.status,payment_type:d.type,special_payment:!!d.subscription||!!d.smart_installment||d.paymentMethod==='smart_installment',amount_minor:minor,currency:d.currency,paid_at:d.paidAt||null,email,verified_at:new Date(now).toISOString()};
}
function createLiveDelivery(config,fetcher=fetch,now=()=>Date.now()){
 const ready=config.enabled===true&&config.url===TARGET&&/^sb_secret_[\w-]+$/.test(config.key||'')&&typeof config.secret==='string'&&config.secret.length>=16&&!!config.clientId&&!!config.clientSecret;
 let cached=null,running=false;
 const reply=(res,status,result)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({result}));};
 async function request(url,opts,timeout=10000){const r=await fetcher(url,{...opts,redirect:'error',signal:AbortSignal.timeout(timeout)});if(!r.ok)throw Error('Upstream failed');return r.status===204?null:r.json();}
 async function db(name,body={},timeout=10000){return request(TARGET+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)},timeout);}
 async function bearer(){if(cached&&cached.until>now())return cached.value;const d=await request(API+'token/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'client_id='+encodeURIComponent(config.clientId)+'&client_secret='+encodeURIComponent(config.clientSecret)});if(typeof d?.access_token!=='string'||!d.access_token||!Number.isFinite(d.expires_in)||d.expires_in<=0)throw Error('Invalid API token');cached={value:d.access_token,until:now()+Math.max(0,d.expires_in*1000-60000)};return cached.value;}
 async function readOrder(job){const token=await bearer();const order=verifiedOrder(await request(API+'orders/'+job.order_id+'/',{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'}}),job,now());if(['refund','chargeback'].includes(job.event)&&!['refunded','chargedback'].includes(order.status))throw Error('Terminal status not yet verified');return order;}
 async function handle(req,res){
  if(req.method!=='POST'){reply(res,405,'method_not_allowed');return;}
  if(!ready){reply(res,503,'delivery_disabled');return;}
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')){reply(res,415,'invalid_content_type');return;}
  let body;
  try{const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>262144){reply(res,413,'body_too_large');return;}chunks.push(chunk);}body=Buffer.concat(chunks);}catch{reply(res,400,'invalid_body');return;}
  if(!verifySignature(body,req.headers['x-cakto-timestamp'],req.headers['x-cakto-signature'],config.secret,Math.floor(now()/1000))){reply(res,401,'invalid_signature');return;}
  let events;
  try{events=liveEvents(JSON.parse(body.toString('utf8')));}catch{reply(res,400,'unsupported_event');return;}
  try{const n=await db('cakto_live_enqueue',{p_events:events},5000);if(n!==events.length)throw Error('Queue not confirmed');reply(res,200,'queued');}catch{reply(res,503,'queue_unavailable');}
 }
 async function tick(){
  if(!ready||running)return;
  running=true;let job,reason='upstream';
  try{
   job=await db('cakto_live_claim');
   if(job===null)return;
   if(!ID.test(job?.order_id||'')||!ID.test(job.external_product_id||'')||!ID.test(job.external_offer_id||'')||!UUID.test(job.lease_id||''))throw Error('Invalid job');
   let order=await readOrder(job);reason='processing';
   const apply=()=>db('cakto_live_apply',{p_order_id:job.order_id,p_lease:job.lease_id,p_api:order});
   let result=await apply();
   if(result?.result==='needs_invite'){
    if(order.status!=='paid'||!order.email||order.special_payment)throw Error('Invite not allowed');
    reason='invite';
    // Supabase invitations verify ownership through the configured email flow.
    await request(TARGET+'/auth/v1/invite',{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify({email:order.email})});
    reason='upstream';order=await readOrder(job);reason='processing';result=await apply();
   }
   if(!['stale','delivered','already_delivered','revoked','terminal_order','terminal_without_delivery','identity_mismatch','status_review','invalid_verification','special_payment_review','customer_review','amount_review','offer_not_approved','offer_terms_mismatch'].includes(result?.result))throw Error('Unconfirmed result');
  }catch{
   if(job&&ID.test(job.order_id||'')&&UUID.test(job.lease_id||'')){try{await db('cakto_live_retry',{p_order_id:job.order_id,p_lease:job.lease_id,p_reason:reason});}catch{}}
  }finally{running=false;}
 }
 return {ready,handle,tick};
}
module.exports={createLiveDelivery,verifiedOrder,liveEvents};
