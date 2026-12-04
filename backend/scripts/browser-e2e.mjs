#!/usr/bin/env node
// Real Chromium rendering smoke test. No external requests, accounts or credentials.
import {createServer} from 'node:http';
import {readFile, mkdtemp, rm, stat} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveStaticPath} from './smoke-static-http.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist=path.join(root,'static-showcase');
const routes=['/','/ru/','/by/','/demo/','/pricing/'];
const browser=process.env.CHROMIUM_BIN||'/usr/bin/chromium';
const browserTimeout=Number(process.env.SELLERGUARD_BROWSER_TIMEOUT_MS||12000);
if(!Number.isSafeInteger(browserTimeout)||browserTimeout<1000||browserTimeout>120000)throw Error('Invalid SELLERGUARD_BROWSER_TIMEOUT_MS (1000..120000)');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
function run(args,timeout=browserTimeout){return new Promise((resolve,reject)=>{
 const p=spawn(browser,args,{stdio:['ignore','pipe','pipe'],detached:process.platform!=='win32'});
 let out='',err='',settled=false;
 const stop=()=>{try{if(process.platform!=='win32')process.kill(-p.pid,'SIGKILL');else p.kill('SIGKILL')}catch{}};
 const finish=(error,result)=>{if(settled)return;settled=true;clearTimeout(timer);error?reject(error):resolve(result)};
 const timer=setTimeout(()=>{stop();finish(Error(`Chromium timed out after ${timeout}ms; executable=${browser}; stderr=${err.slice(-500)}`))},timeout);
 p.stdout.on('data',x=>{out+=x});p.stderr.on('data',x=>{err+=x});
 p.on('error',e=>finish(e));
 p.on('close',code=>code===0?finish(null,out):finish(Error(`Chromium exit ${code}: ${err.slice(-800)}`)));
});}

const server=createServer(async(req,res)=>{const p=resolveStaticPath(new URL(req.url,'http://localhost').pathname);if(!p){res.writeHead(400).end();return}const filename=path.join(dist,p.slice(1));try{const b=await readFile(filename);res.writeHead(200,{'content-type':mime[path.extname(filename)]||'application/octet-stream','x-content-type-options':'nosniff'});res.end(b)}catch{res.writeHead(404).end()}});
const temp=await mkdtemp(path.join(tmpdir(),'sellerguard-browser-'));
try{
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 const origin=`http://127.0.0.1:${server.address().port}`;
 // Distinguish browser startup failures from app routing failures before testing pages.
 try {
  const probe=await run(['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--dump-dom','about:blank']);
  if(!/<html[\s>]/i.test(probe))throw Error('No HTML returned by Chromium preflight');
 } catch(e) {
  throw Error(`Chromium preflight failed (no page assertions executed): ${e.message}`);
 }
 const results=[];
 for(const route of routes){
  const html=await run(['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--no-default-browser-check','--virtual-time-budget=1200','--dump-dom',origin+route]);
  if(!/<title>[^<]+<\/title>/i.test(html)||!/<body[\s>]/i.test(html)||!/<h1[\s>]/i.test(html))throw Error(`${route}: rendered DOM missing title/body/h1`);
  if(/chrome-error:\/\/|ERR_CONNECTION_REFUSED|This site can.t be reached/i.test(html))throw Error(`${route}: browser navigation error`);
  results.push(route);
 }
 const screenshot=path.join(temp,'mobile.png');
 await run(['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-background-networking','--no-first-run','--window-size=390,844',`--screenshot=${screenshot}`,'--virtual-time-budget=1200',origin+'/']);
 const size=(await stat(screenshot)).size;
 if(size<3000)throw Error('Mobile screenshot unexpectedly small');
 console.log(JSON.stringify({ok:true,engine:'Chromium headless',renderedRoutes:results,mobileScreenshotBytes:size,scope:'DOM render and mobile screenshot; no click flows or layout assertions'},null,2));
}finally{await new Promise(ok=>server.close(ok));await rm(temp,{recursive:true,force:true});}
