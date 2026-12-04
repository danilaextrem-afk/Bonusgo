#!/usr/bin/env node
import {createServer} from 'node:http';
import {readFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {getCsp} from './static-csp.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist=path.join(root,'static-showcase');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.csv':'text/csv; charset=utf-8','.txt':'text/plain; charset=utf-8'};
export async function listPages(folder=dist){const out=[];for(const entry of await readdir(folder,{withFileTypes:true})){const p=path.join(folder,entry.name);if(entry.isDirectory())out.push(...await listPages(p));else if(entry.name==='index.html')out.push('/'+path.relative(dist,path.dirname(p)).split(path.sep).filter(Boolean).join('/')+(p===path.join(dist,'index.html')?'':'/'));}return out.sort();}
export function resolveStaticPath(urlPath){let decoded;try{decoded=decodeURIComponent(urlPath)}catch{return null}if(decoded.includes('\\')||decoded.includes('\0')||decoded.split('/').includes('..'))return null;const normalized=path.posix.normalize(decoded);if(!normalized.startsWith('/'))return null;return normalized.endsWith('/')?normalized+'index.html':normalized;}
export async function runSmoke(){
 const pages=await listPages();const server=createServer(async(req,res)=>{const u=new URL(req.url,'http://localhost');const resolved=resolveStaticPath(u.pathname);if(!resolved){res.writeHead(400);res.end();return;}try{const file=path.join(dist,resolved.slice(1));const data=await readFile(file);res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','x-content-type-options':'nosniff'});res.end(data);}catch{res.writeHead(404);res.end();}});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const origin=`http://127.0.0.1:${server.address().port}`;let assets=0;
 try{for(const route of pages){const response=await fetch(origin+route);if(response.status!==200)throw Error(`${route}: HTTP ${response.status}`);const html=await response.text();const csp=getCsp(html);if(!csp||!csp.includes("connect-src 'none'")||!csp.includes("form-action 'none'"))throw Error(`${route}: CSP missing or weak`);if(!/name=["']robots["']\s+content=["']noindex/i.test(html))throw Error(`${route}: noindex missing`);
  const resources=[...html.matchAll(/\b(?:src|href)=["']([^"']+)["']/gi)].map(m=>m[1]).filter(u=>!u.startsWith('#')&&!/^(?:https?:|mailto:|tel:|data:)/i.test(u));for(const asset of resources){const assetUrl=new URL(asset,origin+route);if(assetUrl.origin!==origin)throw Error(`${route}: external resource`);const r=await fetch(assetUrl);if(r.status!==200)throw Error(`${route}: resource ${asset} HTTP ${r.status}`);assets++;}
 }
 return {ok:true,pages:pages.length,resourceRequests:assets,mode:'HTTP fetch (not browser E2E)'};
 }finally{await new Promise(resolve=>server.close(resolve));}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{console.log(JSON.stringify(await runSmoke(),null,2))}catch(e){console.error(e.message);process.exitCode=1}}
