#!/usr/bin/env node
/** Fail closed: no preview HTML may expose indexable SEO metadata. */
import {readdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
function attrs(tag){
 const result=new Map();
 for(const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)){
  const raw=match[2]??match[3]??match[4];
  const value=raw.replace(/&(?:#x([\da-f]+)|#(\d+)|([a-z]+));/gi,(all,hex,dec,named)=>{
   if(hex||dec){const n=parseInt(hex||dec,hex?16:10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):all;}
   return ({amp:'&',quot:'"',apos:"'",colon:':',lt:'<',gt:'>'})[named.toLowerCase()]??all;
  });
  result.set(match[1].toLowerCase(),value.trim().toLowerCase());
 }
 return result;
}
export async function auditPreviewSeo(dir=path.join(root,'static-showcase')){
 const issues=[];let pages=0;
 async function walk(folder){for(const entry of await readdir(folder,{withFileTypes:true})){
  const absolute=path.join(folder,entry.name);
  if(entry.isDirectory())await walk(absolute);
  else if(entry.isFile()&&entry.name.endsWith('.html')){
   pages++;const html=await readFile(absolute,'utf8');const rel=path.relative(dir,absolute);
   let noindex=false;
   for(const tag of html.match(/<(?:meta|link|script)\b[^>]*>/gi)||[]){
    const a=attrs(tag);const kind=/^<\s*(\w+)/.exec(tag)?.[1]?.toLowerCase();
    if(kind==='meta'){
     if(a.get('name')==='robots'&&/(?:^|[\s,])noindex(?:$|[\s,])/.test(a.get('content')||''))noindex=true;
     if(a.get('property')==='og:url'||a.get('name')==='twitter:url')issues.push(`${rel}: public URL metadata in preview`);
    }
    if(kind==='link'&&/(?:^|\s)(?:canonical|alternate)(?:$|\s)/.test(a.get('rel')||''))issues.push(`${rel}: canonical/alternate in preview`);
    if(kind==='script'&&a.get('type')==='application/ld+json')issues.push(`${rel}: structured data in preview`);
   }
   if(!noindex)issues.push(`${rel}: missing noindex`);
  }
 }}
 await walk(dir);
 const robots=await readFile(path.join(dir,'robots.txt'),'utf8').catch(()=> '');
 // Exact restrictive file: additional crawler groups/Allow directives are not permitted.
 if(!/^\s*User-agent:\s*\*\s*\r?\nDisallow:\s*\/\s*$/i.test(robots))issues.push('robots.txt: preview must disallow all');
 if((await readdir(dir)).some(name=>/^sitemap(?:[-.]|$)/i.test(name)))issues.push('sitemap: preview must not expose sitemap');
 return {ok:issues.length===0,pages,issues};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const result=await auditPreviewSeo();console.log(JSON.stringify(result,null,2));if(!result.ok)process.exitCode=1;
}
