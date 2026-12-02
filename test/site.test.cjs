const test = require('node:test');
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {once} = require('node:events');
test('homepage and original image assets served; unknown routes return 404', async () => {
 const child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});
 try {
  const port=await new Promise((resolve,reject)=>{child.stdout.once('data', b=>resolve(Number(b.toString().match(/:(\d+)/)[1]))); child.once('exit',code=>reject(new Error('Server exited: '+code)));});
  const base='http://127.0.0.1:'+port;
  const page=await fetch(base); assert.equal(page.status,200); assert.match(await page.text(),/Sua próxima fonte de renda/);
  for (const path of ['/assets/bia.webp','/assets/logo.webp']) {const r=await fetch(base+path); assert.equal(r.status,200); assert.equal(r.headers.get('content-type'),'image/webp');}
  assert.equal((await fetch(base+'/api/webhooks/cakto')).status,404);
 } finally {child.kill();}
});
