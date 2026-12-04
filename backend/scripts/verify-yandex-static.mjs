#!/usr/bin/env node
// Fail-closed audit of the directory intended for a public Yandex Object Storage bucket.
import {readdir,readFile,lstat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {cspPolicy,getCsp} from './static-csp.mjs';
const utf8Decoder = new TextDecoder('utf-8',{fatal:true});
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export async function auditStatic(dir){
 const issues=[];const files=[];const seenNames=new Set();let totalBytes=0;
 const allowed=new Set(['.html','.css','.js','.svg','.csv','.txt','.xml']);
 async function walk(base){
  for(const entry of await readdir(base,{withFileTypes:true})){
   const full=path.join(base,entry.name);const rel=path.relative(dir,full).replaceAll(path.sep,'/');
   const stat=await lstat(full);
   // Reject hidden paths and case-fold collisions: Object Storage keys are case-sensitive,
   // while local developer machines may not be. Neither belongs in a public release.
   if(rel.split('/').some(part=>part.startsWith('.'))){issues.push(`Hidden path forbidden: ${rel}`);continue;}
   const folded=rel.toLowerCase();
   if(seenNames.has(folded))issues.push(`Case-insensitive path collision: ${rel}`);
   seenNames.add(folded);
   if(stat.isSymbolicLink()){issues.push(`Symlink forbidden: ${rel}`);continue;}
   if(stat.isDirectory()){await walk(full);continue;}
   if(!stat.isFile()){issues.push(`Non-file: ${rel}`);continue;}
   if(!allowed.has(path.extname(entry.name).toLowerCase()))issues.push(`Extension not allowed: ${rel}`);
   if(/(^|\/)(\.env|\.git|node_modules|data|fixtures|tests|src|server\.js|package(-lock)?\.json)(\/|$)/i.test(rel))issues.push(`Private path: ${rel}`);
   if(stat.size>3*1024*1024)issues.push(`Oversized file: ${rel}`);
   totalBytes+=stat.size;
   const raw=await readFile(full);
   let content='';
   try { content=utf8Decoder.decode(raw); } catch { issues.push(`Invalid UTF-8: ${rel}`); continue; }
   if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(content)) issues.push(`Control characters or binary data: ${rel}`);
   if(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:YC|AWS)_(?:SECRET_ACCESS_KEY|ACCESS_KEY_ID)\s*[:=]|(?:postgres(?:ql)?:\/\/)[^\s"']+@/i.test(content))issues.push(`Possible secret: ${rel}`);
   // Database locations are non-public infrastructure metadata even when not credentials.
   if(/grpcs:\/\/ydb\.serverless\.yandexcloud\.net(?::2135)?\/|\/ru-central1\/b1[a-z0-9-]{8,}\/etn[a-z0-9-]{8,}/i.test(content))issues.push(`Cloud database address leaked: ${rel}`);
   if(/<form[^>]+(?:action\s*=\s*["']?\/api|enctype\s*=\s*["']?multipart)/i.test(content))issues.push(`Live upload form: ${rel}`);
   // Block indirect third-party execution and network calls that HTML tag checks miss.
   // Conservative by design: the public demo must be self-contained and offline-capable.
   const extension=path.extname(rel).toLowerCase();
   if(extension==='.css' && /@import\b/i.test(content))issues.push(`CSS @import forbidden: ${rel}`);
   if(extension==='.js'){
    if(/\bimport\s*(?:\(|(?:[^;\n]*?\bfrom\s*)?)["'`]\s*(?:https?:)?\/\//i.test(content))issues.push(`Remote JavaScript import forbidden: ${rel}`);
    if(/\b(?:fetch|importScripts)\s*\(\s*["'`]\s*(?:https?:)?\/\//i.test(content))issues.push(`Remote JavaScript network call forbidden: ${rel}`);
    if(/\bnew\s+(?:WebSocket|EventSource)\s*\(\s*["'`]\s*(?:wss?:|https?:)?\/\//i.test(content))issues.push(`Remote realtime connection forbidden: ${rel}`);
   }

   // Public preview must not silently execute third-party code or embed remote frames.
   // External ordinary anchor links remain permitted; only active HTML resources are restricted.
   if(path.extname(rel).toLowerCase()==='.html'){
    if(getCsp(content)!==null && getCsp(content)!==cspPolicy(content))issues.push(`CSP hash or policy mismatch: ${rel}`);
    // Inline event handlers and scriptable URL attributes bypass ordinary resource checks.
    // Inspect tag attributes (not text nodes) to avoid false positives on documentation.
    for(const tag of content.match(/<[a-z][^>]*>/gi)||[]){
     if(/\s+on[a-z][a-z0-9_-]*\s*=/i.test(tag))issues.push(`Inline event handler forbidden: ${rel}`);
     for(const match of tag.matchAll(/\b(?:href|src|action|formaction|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)){
      const value=(match[1]??match[2]??match[3]).replace(/&(?:#(?:x([0-9a-f]+)|([0-9]+))|colon);/gi,(_,hex,dec)=>hex?String.fromCodePoint(parseInt(hex,16)):dec?String.fromCodePoint(parseInt(dec,10)):':').replace(/[\u0000-\u0020\u007f]+/g,'').toLowerCase();
      if(/^(?:javascript|vbscript|data):/.test(value))issues.push(`Scriptable URL forbidden: ${rel}`);
     }
    }
    for(const tag of content.match(/<(?:script|iframe|link)\b[^>]*>/gi)||[]){
     const name=(/^<([a-z]+)/i.exec(tag)||[])[1]?.toLowerCase();
     const attr=name==='link'?'href':'src';
     const value=new RegExp('\\b'+attr+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))','i').exec(tag);
     const url=value&&(value[1]??value[2]??value[3]);
     if(url && /^(?:https?:)?\/\//i.test(url))issues.push(`Remote active resource forbidden: ${rel}`);
    }
   }
   files.push(rel);
  }
 }
 await walk(dir);
 if(totalBytes>20*1024*1024)issues.push(`Public bundle exceeds 20 MiB: ${totalBytes} bytes`);
 for(const required of ['index.html','demo/index.html','robots.txt','404.html'])if(!files.includes(required))issues.push(`Missing ${required}`);
 const robots=files.includes('robots.txt')?await readFile(path.join(dir,'robots.txt'),'utf8'):'';
 if(!/Disallow:\s*\//.test(robots))issues.push('Preview must be blocked from indexing');
 return {ok:issues.length===0,issues,files:files.sort()};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dir=path.resolve(process.argv[2]||path.join(root,'static-showcase'));
 const report=await auditStatic(dir);
 console.log(JSON.stringify({ok:report.ok,fileCount:report.files.length,issues:report.issues},null,2));
 if(!report.ok)process.exitCode=1;
}
