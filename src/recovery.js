'use strict';
const TARGET='https://gntgpottpdtyrrytpaon.supabase.co';
const validEmail=v=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
function validInput(email,code,secret,confirmation){return validEmail(email)&&typeof code==='string'&&/^\d{6}$/.test(code)&&typeof secret==='string'&&secret.length>=12&&Buffer.byteLength(secret,'utf8')<=72&&secret===confirmation;}
function createRecovery(config,fetcher=fetch,now=()=>Date.now()){
 if(config.url!==TARGET||!/^sb_publishable_[\w-]+$/.test(config.key||''))throw Error('Invalid Auth config');
 const enabled=config.enabled===true,limits=new Map();
 function allow(key,max,period){const t=now();for(const [k,v] of limits)if(v.end<=t)limits.delete(k);const v=limits.get(key);if(v){if(v.n>=max)return false;v.n++;return true;}if(limits.size>=10000)return false;limits.set(key,{n:1,end:t+period});return true;}
 async function req(path,method,body,token){const h={apikey:config.key,Accept:'application/json','Content-Type':'application/json'};if(token)h.Authorization='Bearer '+token;return fetcher(TARGET+'/auth/v1/'+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});}
 async function send(email,client='local'){
  if(!enabled||!validEmail(email))throw Error('Invalid request');
  if(!allow('send-client:'+client,12,600000)||!allow('send-email:'+email.toLowerCase(),1,60000))return;
  try{await req('recover','POST',{email});}catch{}
 }
 async function reset(kind,email,code,secret,confirmation,client='local'){
  if(!enabled||!['invite','recovery'].includes(kind)||!validInput(email,code,secret,confirmation))throw Error('Invalid input');
  if(!allow('verify-client:'+client,30,600000)||!allow('verify-email:'+email.toLowerCase(),6,600000))throw Error('Try later');
  const verified=await req('verify','POST',{email,token:code,type:kind});
  if(!verified.ok)throw Error('Code invalid');
  const data=await verified.json(),token=data.access_token;
  if(typeof token!=='string'||!token||typeof data.user?.email!=='string'||data.user.email.toLowerCase()!==email.toLowerCase())throw Error('Unexpected Auth response');
  // Check current identity and role using the verified user token. The public
  // student flow is not an administrative recovery tool.
  try{
   const identity=await config.auth.session(token);
   if(!identity||identity.admin)throw Error('Student account required');
   const updated=await req('user','PUT',{password:secret},token);
   if(!updated.ok)throw Error('Could not update account');
  }finally{
   try{await req('logout?scope=local','POST',{},token);}catch{}
  }
 }
 return {enabled,send,reset};
}
module.exports={createRecovery,validInput};
