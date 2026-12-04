import {createHash} from 'node:crypto';
// Hash the exact inline script bytes. CSP meta is effective only after its position in <head>.
export function scriptHashes(html){
 const hashes=[];
 for(const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
  if(/\bsrc\s*=/i.test(match[1]))continue;
  if(!match[2].trim())continue;
  hashes.push("'sha256-"+createHash('sha256').update(match[2],'utf8').digest('base64')+"'");
 }
 return [...new Set(hashes)];
}
export function cspPolicy(html){
 // Inline style attributes in legacy pages require unsafe-inline for style only.
 // No unsafe-inline for scripts, no network connections, frames, forms or objects.
 const scripts=["'self'",...scriptHashes(html)].join(' ');
 return `default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; script-src ${scripts}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; frame-src 'none'; manifest-src 'self'`;
}
export function withCsp(html){
 if(!/<head(?:\s[^>]*)?>/i.test(html))throw Error('HTML head required for CSP');
 if(/http-equiv\s*=\s*["']Content-Security-Policy/i.test(html))throw Error('Duplicate CSP');
 const policy=cspPolicy(html).replaceAll('&','&amp;').replaceAll('"','&quot;');
 return html.replace(/<head(?:\s[^>]*)?>/i,m=>m+`<meta http-equiv="Content-Security-Policy" content="${policy}">`);
}
export function getCsp(html){
 const match=/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"\s*\/?\s*>/i.exec(html);
 return match?.[1]?.replaceAll('&quot;','"').replaceAll('&amp;','&')??null;
}
