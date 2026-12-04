import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {readFile,stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const dist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../static-showcase');
test('static preview keeps AURORA design and safe offline demo, with links resolving locally',async()=>{
 const paths=['index.html','demo/index.html','for-wildberries/index.html','for-ozon/index.html','pricing/index.html','ru/index.html','by/index.html','tools/margin/index.html','robots.txt'];
 for(const file of paths)assert.ok((await stat(path.join(dist,file))).size>0,file);
 const home=await readFile(path.join(dist,'index.html'),'utf8');
 const demo=await readFile(path.join(dist,'demo/index.html'),'utf8');
 const regional=await readFile(path.join(dist,'by/index.html'),'utf8');
 assert.match(home,/Премиальная|ПРЕМИАЛЬНАЯ/);
 assert.match(home,/Демонстрационная версия/);
 assert.match(home,/Открыть демо/);
 assert.match(demo,/SELLERGUARD_OFFLINE_FIXTURES/);
 assert.match(demo,/Демо-расчёты \(встроены\)/);
 assert.match(regional,/premium-theme\.css/);
 assert.match(regional,/robots.*noindex/i);
 assert.doesNotMatch(regional,/href="\.\.\/app/);
 assert.match(await readFile(path.join(dist,'robots.txt'),'utf8'),/Disallow: \/$/m);
 // Every internal asset and page link must exist after extraction.
 for(const file of paths.filter(p=>p.endsWith('.html'))){
  const html=await readFile(path.join(dist,file),'utf8');
  const links=[...html.matchAll(/\b(?:href|src)="([^"#?]+)(?:[?#][^"]*)?"/g)].map(m=>m[1]);
  for(const link of links){
   if(/^(?:https?:|mailto:|data:|javascript:)/.test(link)||link.startsWith('#'))continue;
   const target=path.resolve(path.join(dist,path.dirname(file)),link);
   let candidate=target;
   try{if((await stat(target)).isDirectory())candidate=path.join(target,'index.html')}
   catch{assert.fail(`Missing link: ${file}: ${link}`)}
   await stat(candidate).catch(()=>assert.fail(`Missing file: ${file}: ${link}`));
  }
 }
});
