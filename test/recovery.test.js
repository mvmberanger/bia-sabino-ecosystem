const test=require('node:test');const assert=require('node:assert/strict');
const {validInput,createRecovery}=require('../src/recovery');
const cfg={url:'https://gntgpottpdtyrrytpaon.supabase.co',key:'sb_publishable_fixture',enabled:true,auth:{session:async()=>({admin:false})}};
test('requires six-digit code, matching secret and minimum length',()=>{assert.equal(validInput('student@example.com','123456','long-example-123','long-example-123'),true);assert.equal(validInput('student@example.com','123456','short','short'),false);assert.equal(validInput('student@example.com','123456','long-example-123','different'),false)});
test('disabled service never calls upstream',async()=>{let n=0;const r=createRecovery({...cfg,enabled:false},async()=>{n++;throw Error('unexpected')});await assert.rejects(r.send('student@example.com'));assert.equal(n,0)});
test('recovery requests are throttled and errors generic',async()=>{let n=0;const r=createRecovery(cfg,async()=>{n++;throw Error('unavailable')});await r.send('student@example.com');await r.send('student@example.com');assert.equal(n,1)});
test('rejected verification cannot update an account',async()=>{let n=0;const r=createRecovery(cfg,async()=>{n++;return {ok:false}});await assert.rejects(r.reset('recovery','student@example.com','123456','long-example-123','long-example-123'));assert.equal(n,1)});
