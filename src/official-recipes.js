'use strict';
const {scaled,fmt}=require('./pro-math');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function parseRecipe(f){
 const name=(f.get('name')||'').trim(),y=f.get('yield_qty'),preparation=(f.get('preparation')||'').trim(),lesson_id=f.get('lesson_id')||null,published=f.get('published')==='yes';
 if(!name||name.length>160||!/^[1-9]\d{0,5}$/.test(y||'')||Number(y)>100000||preparation.length>4000||(lesson_id&&!UUID.test(lesson_id)))throw Error('Invalid recipe');
 const raw=(f.get('items')||'').trim();if(raw.length>12000)throw Error('Too many items');
 const rows=raw?raw.split(/\r?\n/).filter(l=>l.trim()):[],seen=new Set();if(rows.length>80||published&&!rows.length)throw Error('Invalid ingredient list');
 const items=rows.map(l=>{const parts=l.split('|').map(x=>x.trim());if(parts.length!==4)throw Error('Use name | type | amount | unit');let [name,kind,qty,unit]=parts;kind=({ingrediente:'ingredient',embalagem:'packaging'})[kind];if(!name||name.length>120||!kind||!['g','kg','ml','l','L','un'].includes(unit)||qty.length>20)throw Error('Invalid item');let q=scaled(qty,3);if(unit==='kg'||unit.toLowerCase()==='l'){q*=1000n;unit=unit==='kg'?'g':'ml';}if(q<1n||q>1000000000n)throw Error('Invalid quantity');const k=JSON.stringify([name.toLowerCase(),kind,unit]);if(seen.has(k))throw Error('Duplicate ingredient');seen.add(k);return {name,kind,qty:fmt(q,3),unit};});
 return {name,yield_qty:Number(y),preparation,lesson_id,items,published};
}
module.exports={parseRecipe};
