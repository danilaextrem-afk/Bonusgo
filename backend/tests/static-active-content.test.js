import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {auditStatic} from '../scripts/verify-yandex-static.mjs';
async function site(html,fn){const dir=await mkdtemp(path.join(os.tmpdir(),'sg-active-'));try{await mkdir(path.join(dir,'demo'));for(const file of ['index.html','404.html','demo/index.html'])await writeFile(path.join(dir,file),html);await writeFile(path.join(dir,'robots.txt'),'User-agent: *\nDisallow: /\n');await fn(await auditStatic(dir));}finally{await rm(dir,{recursive:true,force:true});}}
for(const [name,html] of [
 ['remote script','<script src="https://example.com/sdk.js"></script>'],
 ['protocol-relative script','<script src="//example.com/sdk.js"></script>'],
 ['remote iframe','<iframe src="https://example.com/widget"></iframe>'],
 ['remote stylesheet','<link rel="stylesheet" href="https://example.com/a.css">'],
])test(`reject ${name}`,async()=>site(html,r=>{assert.equal(r.ok,false);assert.match(r.issues.join(' '),/Remote active resource forbidden/)}));
test('ordinary external navigation remains allowed',async()=>site('<a href="https://example.com/">Info</a>',r=>assert.equal(r.ok,true)));
test('local JS and CSS references remain allowed',async()=>site('<script src="app.js"></script><link href="style.css" rel="stylesheet">',r=>assert.equal(r.ok,true)));

for(const [name,html] of [
 ['onclick handler','<button onclick="alert(1)">Click</button>'],
 ['onerror handler','<img src="x" onerror=alert(1)>'],
 ['javascript link','<a href="javascript:alert(1)">click</a>'],
 ['encoded colon','<a href="javaScript&#58;alert(1)">click</a>'],
 ['data HTML','<iframe src="data:text/html,hi"></iframe>'],
 ['formaction','<button formaction="vbscript:msgbox(1)">go</button>'],
])test(`reject ${name}`,async()=>site(html,r=>{assert.equal(r.ok,false);assert.match(r.issues.join(' '),/Inline event handler forbidden|Scriptable URL forbidden/)}));
test('plain text describing onclick remains permitted',async()=>site('<p>Use onclick= in an example</p>',r=>assert.equal(r.ok,true)));
