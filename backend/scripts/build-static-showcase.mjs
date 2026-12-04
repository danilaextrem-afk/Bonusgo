#!/usr/bin/env node
/* Export a safe, genuinely navigable static marketing site + offline synthetic demo.
 * Deployment at a public SEO-indexable URL requires an explicitly approved SITE_URL and SEO_READY=1.
 */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {seoHTML,pages,indexedPaths} from '../src/seo.js';
import {legalHTML} from '../src/legal.js';
import {withCsp} from './static-csp.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dist=path.join(root,'static-showcase');
const siteUrl=String(process.env.SITE_URL||'').trim().replace(/\/$/,'');
const ready=process.env.SEO_READY==='1';
if(ready&&(!/^https:\/\/[^\s/]+(?:\/[^\s]*)?$/.test(siteUrl)||siteUrl.endsWith('.invalid'))){throw Error('Для индексируемого сайта требуется настоящий SITE_URL=https://...')}
const indexable=ready&&Boolean(siteUrl);
const origin=siteUrl||'https://preview.invalid';
const routes=['/','/demo',...Object.keys(pages),'/privacy','/terms'];
const routesNoIndex=new Set(['/privacy','/terms']);
function localLinks(html,prefix){
 return html.replace(/\b(href|src)="(\/[^"?#]*)([?#][^"]*)?"/g,(m,attr,route,suffix='')=>{
  let address=route;
  if(address==='/app')address='/demo';
  if(routes.includes(address)&&address!=='/')address+='/';
  const rel=prefix+address.slice(1);
  return `${attr}="${rel}${suffix}"`;
 });
}
function safeSEO(html){
 if(indexable)return html;
 return html.replace(/<link rel="canonical"[^>]*>/g,'')
  .replace(/<link rel="alternate"[^>]*>/g,'')
  .replace(/<meta property="og:url"[^>]*>/g,'')
  .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g,'')
  .replace('</head>','<meta name="robots" content="noindex,nofollow"></head>');
}
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
for(const f of ['style.css','premium-theme.css','favicon.svg','calculator.js','demo-operations.csv','demo-payout-marketplace.csv','demo-bank.csv','demo-grouped-marketplace.csv','demo-grouped-bank.csv']){
 await copyFile(path.join(root,'public',f),path.join(dist,f));
}
const home=(await readFile(path.join(root,'SELLERGUARD-AURORA-SITE-PREVIEW.html'),'utf8'))
 .replace(/BETA 1\.(?:6|7|8|9|10)/g,'BETA 1.11')
 .replaceAll('SELLERGUARD-AURORA-DEMO.html','/demo')
 .replace('rel="canonical" href="/"',`rel="canonical" href="${origin}/"`)
 .replace('Войти / Начать','Открыть демо')
 .replaceAll('Начать бесплатно','Попробовать демо')
 .replaceAll('Создать кабинет ↗','Посмотреть демо ↗')
 .replace('Это автономный просмотр на вымышленных данных. Регистрация и загрузка реальных файлов отключены до проверки безопасности и юридических требований.','Открываем публичное демо с вымышленными данными. Загрузка настоящих финансовых отчётов пока отключена.')
 .replace('<script>\n(function(){const notice=', '<script>\n(function(){const notice=')
 .replace("e.preventDefault();notice.style.display='block';", "e.preventDefault();location.href='demo/';return;")
 .replace('</header>','</header><div class="publicBetaBanner" role="status">Демонстрационная версия. <strong>Регистрация, приём реальных отчётов и платежи отключены</strong> до завершения проверок.</div>')
 .replace('</head>','<style>.publicBetaBanner{background:linear-gradient(100deg,#7f2acb,#245fe8);color:white;text-align:center;font:600 13px/1.5 system-ui;padding:12px 20px}</style></head>');
await writeFile(path.join(dist,'index.html'),withCsp(safeSEO(localLinks(home,'./'))),'utf8');
const demo=(await readFile(path.join(root,'SELLERGUARD-DEMO-OFFLINE.html'),'utf8')).replace('Движок работает','Демо-расчёты (встроены)');
await mkdir(path.join(dist,'demo'),{recursive:true});
await writeFile(path.join(dist,'demo','index.html'),withCsp(safeSEO(localLinks(demo,'../'))),'utf8');
for(const route of Object.keys(pages)){
 const folder=path.join(dist,route.slice(1));await mkdir(folder,{recursive:true});
 const depth=route.split('/').filter(Boolean).length;
 const prefix='../'.repeat(depth);
 const markup=seoHTML(route,origin,true);
 await writeFile(path.join(folder,'index.html'),withCsp(safeSEO(localLinks(markup,prefix))),'utf8');
}
for(const route of ['/privacy','/terms']){
 const folder=path.join(dist,route.slice(1));await mkdir(folder,{recursive:true});
 await writeFile(path.join(folder,'index.html'),withCsp(safeSEO(localLinks(legalHTML(route),'../'))),'utf8');
}
const missing='<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>404 — Страница не найдена | SELLERGUARD</title></head><body style="margin:0;background:#0c1025;color:white;font:16px system-ui;display:grid;min-height:100vh;place-items:center"><main style="text-align:center"><h1>404 · Страница не найдена</h1><a style="color:#a0aefe" href="./">Вернуться на SELLERGUARD</a></main></body></html>';
await writeFile(path.join(dist,'404.html'),withCsp(missing));
if(indexable){
 const xml=indexedPaths.map(p=>`<url><loc>${(siteUrl+p).replace(/&/g,'&amp;')}</loc></url>`).join('');
 await writeFile(path.join(dist,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${xml}</urlset>`);
 await writeFile(path.join(dist,'robots.txt'),`User-agent: *\nDisallow: /privacy/\nDisallow: /terms/\nSitemap: ${siteUrl}/sitemap.xml\n`);
}else{
 await writeFile(path.join(dist,'robots.txt'),'User-agent: *\nDisallow: /\n');
}
await writeFile(path.join(dist,'README-DEPLOY.txt'),`SELLERGUARD static preview. No registration, data uploads or payments.\nSEO indexation: ${indexable?'ENABLED by explicit SEO_READY and SITE_URL':'DISABLED until legal/operator details and real domain are approved'}.\nThis is a static demo based exclusively on fictitious test data, NOT the live finance backend.\nFor live processing use the full source server locally with synthetic data and follow production gates.\n`);
console.log(`Static showcase exported: ${dist} (${routes.length} pages, ${indexable?'SEO ready':'noindex'})`);
