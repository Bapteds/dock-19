import {createRequire} from 'node:module';
const r=createRequire(new URL('../../package.json',import.meta.url));
let p;for(const n of ['playwright','playwright-core','@playwright/test','puppeteer'])try{p=r(n);break}catch{}
const [,,html,out,w,h,sel]=process.argv;
const b=await p.chromium.launch({channel:'chrome'});const g=await b.newPage({viewport:{width:+w,height:+h}});
await g.goto('file://'+html);await g.evaluate(()=>document.fonts.ready);await g.waitForTimeout(300);
if(sel){const e=await g.$$(sel);for(const x of e){await x.screenshot({path:out+'/'+await x.getAttribute('id')+'.jpg',type:'jpeg',quality:92})}}
else await g.screenshot({path:out,type:'jpeg',quality:85,fullPage:true});await b.close();
