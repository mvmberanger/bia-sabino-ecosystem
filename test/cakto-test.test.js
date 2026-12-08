const test=require('node:test');const assert=require('node:assert/strict');const {createHmac}=require('node:crypto');
const {verifySignature,normalize}=require('../src/cakto-test');
const secret='test-only-key',ts='1796688000',body=Buffer.from('{"event":"purchase_approved"}');
const sign=(b,t)=>'v1='+createHmac('sha256',secret).update(t+'.').update(b).digest('hex');
test('signature authenticates raw body and refuses tampering and stale timestamp',()=>{const now=Number(ts);assert.equal(verifySignature(body,ts,sign(body,ts),secret,now),true);assert.equal(verifySignature(Buffer.from('{}'),ts,sign(body,ts),secret,now),false);assert.equal(verifySignature(body,ts,sign(body,ts),secret,now+301),false);assert.equal(verifySignature(body,ts,'bad',secret,now),false)});
const d={id:'order-test',status:'paid',offer_type:'main',product:{id:'product-test'},offer:{id:'offer-test'},customer:{email:'hidden@example.com',docNumber:'hidden'}};
test('single and grouped orders normalize without customer or secret data',()=>{const p={secret:'never-store',event:'purchase_approved',data:d};const a=normalize(p);assert.deepEqual(a,[{order_id:'order-test',event:'purchase_approved',status:'paid',external_product_id:'product-test',external_offer_id:'offer-test',offer_type:'main'}]);assert.equal(normalize({...p,data:[d,{...d,id:'order-two',offer_type:'orderbump'}]}).length,2);assert.throws(()=>normalize({...p,data:{...d,status:'waiting_payment'}}));assert.throws(()=>normalize({...p,event:'unknown'}))});

test('test inbox preserves observed status for non-approval events even if sample is paid',()=>{
 for(const event of ['pix_gerado','purchase_refused','refund','chargeback']){
  const rows=normalize({event,data:d});assert.equal(rows[0].event,event);assert.equal(rows[0].status,'paid');
 }
 assert.equal(normalize({event:'chargeback',data:{...d,status:'MED'}})[0].status,'MED');
 assert.throws(()=>normalize({event:'pix_gerado',data:{...d,status:'bad status!'}}));
 assert.throws(()=>normalize({event:'refund',data:{...d,product:{}}}));
});
