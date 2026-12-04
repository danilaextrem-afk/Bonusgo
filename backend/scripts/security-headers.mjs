#!/usr/bin/env node
// Offline reference configuration for a trusted HTTPS reverse proxy.
// Not a claim that Object Storage applies these headers.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {cspPolicy,getCsp} from './static-csp.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const headers={
 'X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'strict-origin-when-cross-origin',
 'X-Frame-Options':'DENY',
 'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()',
 'Cross-Origin-Resource-Policy':'same-origin',
 'Strict-Transport-Security':'max-age=31536000',
};
export function validateHeaders(h){
 for(const [k,v] of Object.entries(headers))if(h[k]!==v)throw Error(`Missing or unsafe header: ${k}`);
 if(!h['Content-Security-Policy']?.includes("frame-ancestors 'none'"))throw Error('CSP frame-ancestors missing');
 if(!h['Content-Security-Policy']?.includes("connect-src 'none'"))throw Error('CSP connect-src missing');
 if(/unsafe-inline/.test(h['Content-Security-Policy'].split('script-src ')[1]?.split(';')[0]||''))throw Error('Unsafe inline scripts');
 return true;
}
export async function buildHeaderManifest(dir=path.join(root,'static-showcase')){
 const html=await readFile(path.join(dir,'index.html'),'utf8');
 const policy=getCsp(html);
 if(!policy||policy!==cspPolicy(html))throw Error('Homepage CSP missing or mismatched');
 // A global CSP with a single page's hashes would break scripts on other pages.
 // Therefore the manifest explicitly refuses to prescribe a global script-src policy.
 const result={scope:'reference-only; not deployed',securityHeaders:headers,
  cspDelivery:'per-page CSP meta already in HTML; frame-ancestors requires an HTTP header at the actual HTTPS proxy',
  deploymentGate:'verify HTTPS proxy configuration and page-specific CSP before publishing'};
 return result;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const manifest=await buildHeaderManifest();
 const output=path.join(root,'docs','SECURITY_HEADERS_REFERENCE.json');
 if(process.argv.includes('--check')){
  const existing=JSON.parse(await readFile(output,'utf8'));
  if(JSON.stringify(existing)!==JSON.stringify(manifest))throw Error('Security headers reference is stale');
  console.log('Security header reference verified (offline; not deployed)');
 }else{
  await mkdir(path.dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify(manifest,null,2)+'\n');
  console.log('Wrote offline security header reference');
 }
}
