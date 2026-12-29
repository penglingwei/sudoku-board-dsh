import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
for (const n of [1,2]) {
  const p=await openPage({url:'about:blank',port:16600+n*3,profile:'/tmp/sudoku-work2/chrome-r27s-'+n+'-'+Date.now(),w:1320,h:900});
  const {c,ev,child}=p;
  await c.send('Page.navigate',{url:'file:///tmp/sudoku-work2/evidence-r27-'+n+'.html'}); await sleep(1300);
  const h=await ev(`Math.ceil(document.documentElement.scrollHeight)`);
  await c.send('Emulation.setDeviceMetricsOverride',{width:1320,height:h,deviceScaleFactor:1,mobile:false}); await sleep(500);
  const r=await c.send('Page.captureScreenshot',{format:'png'}); const out='/tmp/sudoku-work2/r27-before-after-'+n+'.png'; fs.writeFileSync(out, Buffer.from(r.data,'base64'));
  console.log('sheet',n,'height',h,'bytes',fs.statSync(out).size);
  try{child.kill()}catch{}
}
process.exit(0);
