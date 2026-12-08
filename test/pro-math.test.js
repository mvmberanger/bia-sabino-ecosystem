const test=require('node:test');const assert=require('node:assert/strict');
const {calculate,scaled,fmt}=require('../src/pro-math');
const ingredients=[{id:'flour',name:'Farinha',unit:'g',pack_qty:1000,pack_price:8,stock_qty:500},{id:'box',name:'Caixa',unit:'un',pack_qty:10,pack_price:10,stock_qty:0}];
const recipes=[{id:'r1',name:'Panetone',yield_qty:10,overhead:5,margin:30,fee:5,planned_qty:15},{id:'r2',name:'Chocotone',yield_qty:5,overhead:0,margin:30,fee:0,planned_qty:5}];
const lines=[{recipe_id:'r1',ingredient_id:'flour',qty:500},{recipe_id:'r1',ingredient_id:'box',qty:10},{recipe_id:'r2',ingredient_id:'flour',qty:250}];
test('batch cost, margin and fee produce a price rounded upward',()=>{const a=calculate(ingredients,recipes,lines);assert.equal(a.costs[0].batch,'19.0000');assert.equal(a.costs[0].unit,'1.9000');assert.equal(a.costs[0].price,'2.93')});
test('shopping aggregates whole batches, subtracts stock once and rounds packs',()=>{const a=calculate(ingredients,recipes,lines);assert.equal(a.shopping[0].required,'1250.000');assert.equal(a.shopping[0].missing,'750.000');assert.equal(a.shopping[0].packs,'1');assert.equal(a.shopping[1].packs,'2');assert.equal(a.total,'28.00')});
test('missing ficha is flagged and cannot produce a false price',()=>{const a=calculate(ingredients,[{...recipes[0],id:'missing'}],[]);assert.equal(a.costs[0].price,null);assert.deepEqual(a.incomplete,['Panetone'])});
test('exact decimals and invalid precision',()=>{assert.equal(scaled('1,25',3),1250n);assert.equal(fmt(1250n,3),'1.250');assert.throws(()=>scaled('1.0001',3));assert.throws(()=>scaled('-1',3))});
