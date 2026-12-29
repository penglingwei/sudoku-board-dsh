import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const p=await openPage({url:'about:blank',port:15100+Math.floor(Math.random()*80),profile:'/tmp/sudoku-work2/chrome-sheet-'+Date.now(),w:1320,h:900});
const {c,ev}=p;
await c.send('Emulation.setDeviceMetricsOverride',{width:1320,height:900,deviceScaleFactor:1,mobile:false});
await c.send('Page.navigate',{url:'file:///tmp/sudoku-work2/evidence-r25.html'}); await sleep(1200);
for(let i=0;i<40;i++){ const ok=await ev(`!!document.querySelector('h1') && document.querySelectorAll('img[src^="data:image"]').length>=4 && [...document.querySelectorAll('img')].every(im=>im.complete&&im.naturalWidth>0)`); if(ok) break; await sleep(300); }
await sleep(500);
console.log('body:', (await ev(`document.body.innerText.slice(0,60)`)).replace(/\n/g,' | '));
const h=await ev(`Math.ceil(document.documentElement.scrollHeight)`);
console.log('content height', h);
await c.send('Emulation.setDeviceMetricsOverride',{width:1320,height:h,deviceScaleFactor:1,mobile:false});
await sleep(900);
const r=await c.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width:1320,height:h,scale:1}});
fs.writeFileSync('/tmp/sudoku-work2/r25-before-after.png', Buffer.from(r.data,'base64'));
console.log('saved', fs.statSync('/tmp/sudoku-work2/r25-before-after.png').size);
p.child.kill(); process.exit(0);
