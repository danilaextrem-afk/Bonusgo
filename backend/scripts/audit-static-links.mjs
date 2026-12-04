#!/usr/bin/env node
/** Inspect static-site navigation and assets before putting the build in a public bucket.
 * All local links must work both on a custom domain and under /BUCKET/ website endpoint.
 */
import {readdir,readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const projectRoot=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const siteRoot=path.join(projectRoot,'static-showcase');
export async function auditStaticLinks(dir=siteRoot){
 const issues=[];const html=[];const files=[];
 async function walk(current){
  for(const entry of await readdir(current,{withFileTypes:true})){
   const abs=path.join(current,entry.name);
   if(entry.isDirectory())await walk(abs);
   else if(entry.isFile()){
    const rel=path.relative(dir,abs).split(path.sep).join('/');
    files.push(rel);
    if(rel.endsWith('.html'))html.push(rel);
   }
  }
 }
 await walk(dir);
 const known=new Set(files);
 for(const filename of html){
  const htmlText=await readFile(path.join(dir,filename),'utf8');
  // Include unquoted HTML attributes; skipping them would hide broken links.
  // Decode common HTML character references before URL policy checks, so
  // e.g. &#x6a;avascript: cannot evade scheme validation.
  for(const tag of htmlText.match(/<[a-z][^>]*>/gi)||[]){
  for(const match of tag.matchAll(/\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)){
   const value=(match[1]??match[2]??match[3]).replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|amp|colon);/gi,(full,hex,dec)=>hex?String.fromCodePoint(parseInt(hex,16)):dec?String.fromCodePoint(parseInt(dec,10)):full.toLowerCase()==='&amp;'?'&':':').trim();
   if(!value||value.startsWith('#'))continue;
   // A public demo must not execute inline URL code or silently fetch remote assets.
   if(/^(?:javascript|data|vbscript|file|blob):/i.test(value)){issues.push(`${filename}: unsafe URL scheme: ${value.slice(0,80)}`);continue;}
   if(value.startsWith('//')||value.startsWith('\\')||value.includes('\\')){issues.push(`${filename}: protocol-relative or backslash URL: ${value.slice(0,80)}`);continue;}
   if(/^(?:https?:|mailto:|tel:)/i.test(value))continue;
   if(/^[a-z][a-z0-9+.-]*:/i.test(value)){issues.push(`${filename}: unsupported URL scheme: ${value.slice(0,80)}`);continue;}
   if(value.startsWith('/')){issues.push(`${filename}: root-absolute URL breaks bucket-prefix endpoint: ${value}`);continue;}
   let parsed;
   try{parsed=new URL(value,`https://example.test/bucket/${filename}`);}catch{issues.push(`${filename}: malformed link: ${value}`);continue;}
   let relative;
   try{relative=decodeURIComponent(parsed.pathname).replace(/^\/bucket\//,'');}catch{issues.push(`${filename}: bad URI encoding: ${value}`);continue;}
   if(!parsed.pathname.startsWith('/bucket/')||relative.startsWith('../')){issues.push(`${filename}: escaping deployment root: ${value}`);continue;}
   if(relative===''||relative.endsWith('/'))relative+='index.html';
   if(!known.has(relative))issues.push(`${filename}: missing target ${value} -> ${relative}`);
  }
  }
 }
 const totalBytes=(await Promise.all(files.map(f=>stat(path.join(dir,f))))).reduce((n,s)=>n+s.size,0);
 return {ok:issues.length===0,issues,htmlPages:html.length,fileCount:files.length,totalBytes};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const result=await auditStaticLinks(process.argv[2]?path.resolve(process.argv[2]):siteRoot);
 console.log(JSON.stringify(result,null,2));
 if(!result.ok)process.exitCode=1;
}
