#!/usr/bin/env node
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dir=path.join(root,'static-showcase');
export function auditDocument(html,name='page'){
 const issues=[];
 const check=(ok,msg)=>{if(!ok)issues.push(`${name}: ${msg}`)};
 check(/<html\b[^>]*\blang=["'](?:ru|en|be)["']/i.test(html),'missing supported document language');
 check(/<meta\s+name=["']viewport["']/i.test(html),'missing mobile viewport');
 check(/<title>[^<\n]+<\/title>/i.test(html),'missing nonempty page title');
 check(/<main\b/i.test(html),'missing main landmark');
 check(/<h1\b/i.test(html),'missing primary heading');
 const ids=new Set();
 for(const m of html.matchAll(/\bid\s*=\s*["\']([^"\']+)["\']/gi)){
  if(ids.has(m[1]))issues.push(`${name}: duplicate id ${m[1]}`);
  ids.add(m[1]);
 }
 for(const m of html.matchAll(/\baria-(?:labelledby|describedby)\s*=\s*["\']([^"\']+)["\']/gi)){
  for(const target of m[1].trim().split(/\s+/))if(!ids.has(target))issues.push(`${name}: unresolved ARIA reference ${target}`);
 }
 for(const m of html.matchAll(/<img\b([^>]*)>/gi))check(/\balt\s*=\s*["'][^"']*["']/i.test(m[1]),'image missing alt attribute');
 for(const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)){
  const label=m[2].replace(/<[^>]*>/g,'').trim();
  check(Boolean(label)||/\b(aria-label|title)\s*=\s*["'][^"']+["']/i.test(m[1]),'button without accessible label');
 }
 return issues;
}
async function walk(p){const out=[];for(const e of await readdir(p,{withFileTypes:true})){const full=path.join(p,e.name);if(e.isDirectory())out.push(...await walk(full));else if(e.name.endsWith('.html'))out.push(full)}return out}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const issues=[];const pages=await walk(dir);
 for(const p of pages)issues.push(...auditDocument(await readFile(p,'utf8'),path.relative(dir,p)));
 console.log(JSON.stringify({ok:issues.length===0,pages:pages.length,issues},null,2));
 if(issues.length)process.exitCode=1;
}
