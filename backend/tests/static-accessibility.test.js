import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {auditDocument} from '../scripts/audit-static-accessibility.mjs';
test('accessibility audit catches missing landmarks and metadata',()=>{
 const issues=auditDocument('<html><head></head><body></body></html>');
 assert.ok(issues.some(x=>x.includes('language')));
 assert.ok(issues.some(x=>x.includes('main landmark')));
 assert.ok(issues.some(x=>x.includes('page title')));
});
test('accessibility audit catches unlabelled images and buttons',()=>{
 const html='<html lang="ru"><head><title>Test</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Test</h1><img src="a.png"><button><svg></svg></button></main></body></html>';
 const issues=auditDocument(html);
 assert.equal(issues.length,2);
});
test('generated 404 includes a descriptive title and noindex',async()=>{
 const html=await readFile(new URL('../static-showcase/404.html',import.meta.url),'utf8');
 assert.match(html,/<title>404/);
 assert.match(html,/name="robots" content="noindex"/);
 assert.deepEqual(auditDocument(html),[]);
});

test('accessibility audit rejects duplicate IDs and broken ARIA references',()=>{
 const base='<html lang="ru"><head><title>Test</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Test</h1>';
 const html=base+'<section id="same"></section><div id="same" aria-labelledby="missing"></div></main></body></html>';
 const issues=auditDocument(html);
 assert.ok(issues.some(x=>x.includes('duplicate id same')));
 assert.ok(issues.some(x=>x.includes('unresolved ARIA reference missing')));
});
test('accessibility audit accepts multiple valid ARIA references',()=>{
 const html='<html lang="ru"><head><title>Test</title><meta name="viewport" content="width=device-width"></head><body><main><h1 id="heading">Test</h1><p id="hint">Help</p><div aria-labelledby="heading hint"></div></main></body></html>';
 assert.deepEqual(auditDocument(html),[]);
});
