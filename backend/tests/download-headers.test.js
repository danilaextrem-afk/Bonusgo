import test from 'node:test';
import assert from 'node:assert/strict';
import {downloadHeaders} from '../src/download-headers.js';
test('download headers use safe attachment names and nosniff',()=>{
 const h=downloadHeaders('sellerguard-review.xlsx');
 assert.equal(h['content-disposition'],'attachment; filename="sellerguard-review.xlsx"');
 assert.equal(h['x-download-options'],'noopen');assert.equal(h['x-content-type-options'],'nosniff');
});
test('download headers reject injection and traversal',()=>{
 for(const name of ['bad\r\nX: injected.csv','../secret.csv','a/secret.csv','a\\secret.csv','report.html','résumé.csv','a..csv'])assert.throws(()=>downloadHeaders(name));
});
