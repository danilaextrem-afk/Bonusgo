import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {auditPreviewSeo} from '../scripts/audit-preview-seo.mjs';
async function fixture(fn){const dir=await mkdtemp(path.join(tmpdir(),'sg-preview-seo-'));try{
 await writeFile(path.join(dir,'robots.txt'),'User-agent: *\nDisallow: /\n');
 await writeFile(path.join(dir,'index.html'),'<head><meta name="robots" content="noindex,nofollow"></head>');
 await fn(dir);
}finally{await rm(dir,{recursive:true,force:true});}}
test('generated preview is explicitly non-indexable',async()=>assert.equal((await auditPreviewSeo()).ok,true));
test('valid preview fixture passes',async()=>fixture(async dir=>assert.equal((await auditPreviewSeo(dir)).ok,true)));
test('indexable HTML fails closed',async()=>fixture(async dir=>{await writeFile(path.join(dir,'index.html'),'<title>oops</title>');assert.match((await auditPreviewSeo(dir)).issues.join(' '),/missing noindex/)}));
test('canonical metadata fails preview',async()=>fixture(async dir=>{await writeFile(path.join(dir,'index.html'),'<meta name="robots" content="noindex"><link rel="canonical" href="https://example.com">');assert.match((await auditPreviewSeo(dir)).issues.join(' '),/canonical/)}));
test('robots allow-all fails preview',async()=>fixture(async dir=>{await writeFile(path.join(dir,'robots.txt'),'User-agent: *\nAllow: /\n');assert.match((await auditPreviewSeo(dir)).issues.join(' '),/robots.txt/)}));
test('sitemap fails preview',async()=>fixture(async dir=>{await writeFile(path.join(dir,'sitemap.xml'),'test');assert.match((await auditPreviewSeo(dir)).issues.join(' '),/sitemap/)}));
test('unquoted and reordered robots attributes still require noindex',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'index.html'),'<meta content="nofollow" name=robots>');
 assert.match((await auditPreviewSeo(dir)).issues.join(' '),/missing noindex/);
}));
test('encoded canonical relation is rejected',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'index.html'),'<meta content=noindex name=robots><link href="https://example.test" rel="canon&#105;cal">');
 assert.match((await auditPreviewSeo(dir)).issues.join(' '),/canonical/);
}));
test('reordered unquoted JSON-LD is rejected',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'index.html'),'<meta content=noindex name=robots><script id=x type=application/ld+json>{}</script>');
 assert.match((await auditPreviewSeo(dir)).issues.join(' '),/structured data/);
}));
test('extra robots crawler group is rejected',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'robots.txt'),'User-agent: *\nDisallow: /\n\nUser-agent: Googlebot\nAllow: /\n');
 assert.match((await auditPreviewSeo(dir)).issues.join(' '),/robots.txt/);
}));
test('alternate sitemap names are rejected',async()=>fixture(async dir=>{
 await writeFile(path.join(dir,'sitemap-index.xml'),'test');
 assert.match((await auditPreviewSeo(dir)).issues.join(' '),/sitemap/);
}));
