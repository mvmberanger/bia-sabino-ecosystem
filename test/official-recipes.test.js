const test=require('node:test'),assert=require('node:assert/strict');
const {parseRecipe}=require('../src/official-recipes');
const {calculate}=require('../src/pro-math');
test('normalizes recipe quantities, rejects duplicates and incomplete publication',()=>{
 const f=new URLSearchParams({name:'Teste',yield_qty:'2',items:'Farinha | ingrediente | 0,5 | kg\nCaixa | embalagem | 2 | un',published:'yes'});
 const r=parseRecipe(f);assert.equal(r.items[0].qty,'500.000');assert.equal(r.items[0].unit,'g');assert.equal(r.items[1].kind,'packaging');
 f.set('items','Farinha | ingrediente | 1 | g\nfarinha | ingrediente | 2 | g');assert.throws(()=>parseRecipe(f));f.set('items','');assert.throws(()=>parseRecipe(f));
});
test('unknown pack cost withholds price but still calculates ingredient quantities',()=>{
 const i={id:'i',name:'Farinha',unit:'g',pack_qty:1000,pack_price:0,stock_qty:0,price_known:false};
 const r={id:'r',name:'Teste',yield_qty:2,planned_qty:3,overhead:0,margin:30,fee:0};
 const c=calculate([i],[r],[{recipe_id:'r',ingredient_id:'i',qty:500}]);
 assert.equal(c.costs[0].price,null);assert.equal(c.shopping[0].required,'1000.000');assert.equal(c.shopping[0].cost,null);assert.equal(c.unpriced.length,1);
});
