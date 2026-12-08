'use strict';
const {createHmac,timingSafeEqual}=require('node:crypto');
const TARGET='https://gntgpottpdtyrrytpaon.supabase.co';
const events=new Map([['purchase_approved','paid'],['purchase_refused','refused'],['pix_gerado','waiting_payment'],['refund','refunded'],['chargeback','chargedback']]);
function verifySignature(body,timestamp,signature,secret,now=Math.floor(Date.now()/1000)){
 if(typeof secret!=='string'||!secret||typeof timestamp!=='string'||!/^\d{10}$/.test(timestamp)||Math.abs(now-Number(timestamp))>300||typeof signature!=='string'||!/^v1=[a-f0-9]{64}$/.test(signature))return false;
 const expected=createHmac('sha256',secret).update(timestamp+'.').update(body).digest();
 return timingSafeEqual(expected,Buffer.from(signature.slice(3),'hex'));
}
function identifier(value,reason){if(typeof value!=='string'||!/^[A-Za-z0-9_-]{1,120}$/.test(value))throw Error(reason);return value;}
function normalize(payload){
 const event=payload?.event,expected=events.get(event);if(!expected)throw Error('unsupported_event');
 const list=Array.isArray(payload.data)?payload.data:[payload.data];if(!list.length||list.length>50)throw Error('invalid_order_list');
 // The test inbox stores observations, never grants access. Fixed samples can retain a paid status for non-approval events.
 return list.map(d=>{if(typeof d?.status!=='string'||!/^[A-Za-z0-9_-]{1,60}$/.test(d.status)||(event==='purchase_approved'&&d.status!==expected))throw Error('invalid_order_status');if(!['main','orderbump','upsell','downsell'].includes(d.offer_type))throw Error('invalid_offer_type');
 return {order_id:identifier(d.id,'invalid_order_id'),event,status:d.status,external_product_id:identifier(d.product?.id,'invalid_product_id'),external_offer_id:d.offer?.id==null?null:identifier(d.offer.id,'invalid_offer_id'),offer_type:d.offer_type};});
}
function createCaktoTest(config,fetcher=fetch){
 const ready=config.url===TARGET&&/^sb_secret_[\w-]+$/.test(config.key||'')&&typeof config.secret==='string'&&config.secret.length>=16;
 const reply=(res,status,code,extra={})=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify({status:code,mode:'homologation_only',...extra}));};
 return async(req,res)=>{
  if(req.method!=='POST'){reply(res,405,'method_not_allowed');return;}
  if(!ready){reply(res,503,'not_configured');return;}
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')){reply(res,415,'invalid_content_type');return;}
  let body;
  try{const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>262144){reply(res,413,'body_too_large');return;}chunks.push(chunk);}body=Buffer.concat(chunks);}catch{reply(res,400,'invalid_body');return;}
  const timestamp=req.headers['x-cakto-timestamp'],signature=req.headers['x-cakto-signature'];
  const signed=timestamp!==undefined||signature!==undefined;
  let authentication;
  if(signed){
   if(!verifySignature(body,timestamp,signature,config.secret)){
    const reason=timestamp===undefined||signature===undefined?'incomplete_headers':typeof timestamp!=='string'||!/^\d{10}$/.test(timestamp)?'invalid_timestamp':Math.abs(Math.floor(Date.now()/1000)-Number(timestamp))>300?'timestamp_outside_window':typeof signature!=='string'||!/^v1=[a-f0-9]{64}$/.test(signature)?'invalid_signature_format':'signature_mismatch';
    reply(res,401,'invalid_signature',{reason});return;
   }
   authentication='hmac';
  }
  let payload;try{payload=JSON.parse(body.toString('utf8'));}catch{reply(res,400,'unsupported_payload');return;}
  // Compatibility only for this isolated test inbox, never for live delivery.
  if(!signed){
   const received=typeof payload?.secret==='string'?Buffer.from(payload.secret):Buffer.alloc(0),expected=Buffer.from(config.secret);
   if(received.length!==expected.length||!timingSafeEqual(received,expected)){reply(res,401,'invalid_signature',{reason:'body_secret_missing_or_mismatch'});return;}
   authentication='body_secret';
  }
  let rows;try{rows=normalize(payload);}catch(e){const allowed=['unsupported_event','invalid_order_list','invalid_order_status','invalid_offer_type','invalid_order_id','invalid_product_id','invalid_offer_id'];reply(res,400,'unsupported_payload',{reason:allowed.includes(e.message)?e.message:'invalid_shape'});return;}
  try{
   const r=await fetcher(TARGET+'/rest/v1/cakto_test_events?on_conflict=order_id,event,status',{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json',Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify(rows),redirect:'error',signal:AbortSignal.timeout(5500)});
   if(!r.ok)throw Error('Persistence failed');reply(res,200,'recorded',{authentication});
  }catch{reply(res,503,'persistence_unavailable');}
 };
}
module.exports={verifySignature,normalize,createCaktoTest};
