import fs from 'node:fs';
import { openPage, sleep } from './hl-lib.mjs';
const p=await openPage({url:'about:blank',port:16591,profile:'/tmp/sudoku-work2/chrome-r26s-'+Date.now(),w:1320,h:900});
const {c,ev,child}=p;
await c.send('Page.navigate',{url:'file:///tmp/sudoku-work2/evidence-r26.html'}); await sleep(1400);
const h=await ev(`Math.ceil(document.documentElement.scrollHeight)`);
await c.send('Emulation.setDeviceMetricsOverride',{width:1320,height:h,deviceScaleFactor:1,mobile:false}); await sleep(500);
const r=await c.send('Page.captureScreenshot',{format:'png'}); fs.writeFileSync('/tmp/sudoku-work2/r26-before-after.png', Buffer.from(r.data,'base64'));
console.log('content height',h,'saved',fs.statSync('/tmp/sudoku-work2/r26-before-after.png').size); try{child.kill()}catch{}; process.exit(0);
