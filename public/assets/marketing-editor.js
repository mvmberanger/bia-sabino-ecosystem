'use strict';
(()=>{
 const $=s=>document.querySelector(s),source=$('#body-source'),headline=$('#headline-source'),caption=$('#caption'),status=$('#marketing-status'),canvas=$('#art');
 if(!source||!headline||!caption||!status)return;
 const fields=['marca','produto','preco','contato'],value=k=>document.querySelector('[name="'+k+'"]')?.value.trim()||'';
 const fill=s=>s.replace(/\{(marca|produto|preco|contato)\}/g,(m,k)=>value(k)||m);
 let photo=null,photoSeq=0,canExport=true;
 function wrapped(ctx,s,max){const lines=[];for(const paragraph of String(s).split(/\n/)){let row='';for(const word of paragraph.split(/\s+/)){let chunk='';for(const ch of word){if(ctx.measureText(chunk+ch).width>max&&chunk){if(row){lines.push(row);row='';}lines.push(chunk);chunk=ch;}else chunk+=ch;}const next=row?row+' '+chunk:chunk;if(ctx.measureText(next).width>max&&row){lines.push(row);row=chunk;}else row=next;}lines.push(row);}return lines;}
 function block(ctx,s,x,y,maxW,maxH,font,size,color){if(!s)return y;let rows;for(let n=size;n>=24;n-=2){ctx.font=font.replace('SIZE',n+'px');rows=wrapped(ctx,s,maxW);if(rows.length*n*1.28<=maxH){ctx.fillStyle=color;for(const line of rows){ctx.fillText(line,x,y+n);y+=n*1.28;}return y;}}canExport=false;return y;}
 function draw(){
  caption.value=fill(source.value);$('#share-text').href='https://wa.me/?text='+encodeURIComponent(caption.value);if(!canvas){status.textContent='Texto atualizado. Confira os campos antes de divulgar.';return;}
  const story=$('#art-format').value==='story',w=1080,h=story?1920:1350,color=$('#art-color').value;canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');canExport=true;
  ctx.fillStyle='#f8f6f0';ctx.fillRect(0,0,w,h);ctx.fillStyle=color;ctx.fillRect(0,0,w,36);
  let y=100;
  y=block(ctx,value('marca')||'Sua confeitaria',72,y,936,150,'600 SIZE system-ui',54,color)+26;
  y=block(ctx,fill(headline.value),72,y,936,story?360:260,'SIZE Georgia',84,'#38271f')+28;
  if(photo){const ph=story?770:440,scale=Math.max(936/photo.naturalWidth,ph/photo.naturalHeight);ctx.save();ctx.beginPath();ctx.rect(72,y,936,ph);ctx.clip();ctx.drawImage(photo,72+(936-photo.naturalWidth*scale)/2,y+(ph-photo.naturalHeight*scale)/2,photo.naturalWidth*scale,photo.naturalHeight*scale);ctx.restore();y+=ph+32;}
  const footer=story?170:150,space=h-y-footer-96;
  if(space<100)canExport=false;else block(ctx,value('produto')||'',72,y,936,space,'600 SIZE system-ui',60,'#38271f');
  ctx.fillStyle=color;ctx.fillRect(0,h-footer,w,footer);
  block(ctx,[value('preco'),value('contato')].filter(Boolean).join(' · '),72,h-footer+20,936,footer-32,'600 SIZE system-ui',46,'#fffdf9');
  const unresolved=/\{(marca|produto|preco|contato)\}/.test(fill(headline.value));
  $('#download-art').disabled=!canExport||unresolved;
  status.textContent=!canExport?'Texto longo demais para o formato. Reduza o título ou contato.':unresolved?'Preencha os dados que faltam no título antes de baixar a arte.':'Prévia atualizada. Confira os dados antes de divulgar.';
 }
 function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 for(const k of fields)document.querySelector('[name="'+k+'"]')?.addEventListener('input',draw);
 for(const e of [source,headline,$('#art-format'),$('#art-color')])e?.addEventListener('input',draw);
 $('#copy-text').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(caption.value);status.textContent='Texto copiado.';}catch{caption.focus();caption.select();status.textContent='Selecione e copie o texto.';}});
 $('#download-text').addEventListener('click',()=>download(new Blob([caption.value],{type:'text/plain;charset=utf-8'}),'bia-marketing.txt'));
 $('#art-photo')?.addEventListener('change',()=>{const seq=++photoSeq,f=$('#art-photo').files?.[0];photo=null;if(!f){draw();return;}if(f.size>15*1024*1024||!['image/jpeg','image/png','image/webp'].includes(f.type)){draw();status.textContent='Escolha uma foto JPEG, PNG ou WebP de até 15 MB.';return;}const url=URL.createObjectURL(f),im=new Image();im.onload=()=>{URL.revokeObjectURL(url);if(seq!==photoSeq)return;photo=im;draw();};im.onerror=()=>{URL.revokeObjectURL(url);if(seq===photoSeq){draw();status.textContent='Não foi possível abrir esta foto.';}};im.src=url;});
 $('#download-art')?.addEventListener('click',()=>{draw();if(!canExport||$('#download-art').disabled)return;canvas.toBlob(b=>{if(b)download(b,'bia-arte-'+$('#art-format').value+'.png');else status.textContent='Não foi possível exportar a arte.';},'image/png');});
 draw();
})();
