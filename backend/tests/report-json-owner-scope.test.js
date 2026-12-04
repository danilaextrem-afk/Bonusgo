import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../server.js',import.meta.url),'utf8');
test('full report serialization fetches reviews through owner-scoped repository',()=>{
 assert.match(source,/function reportJSON\(r,full=false,userId=null\)/);
 assert.match(source,/reviews:repository\.reviews\(userId,r\.org_id,r\.id\)/);
 assert.doesNotMatch(source,/db\.prepare\('SELECT line,state,note,updated FROM report_reviews/);
});
test('single report and account export pass authenticated user to full serializer',()=>{
 assert.match(source,/reportJSON\(row,true,user\.id\),organizationId/);
 assert.match(source,/reportJSON\(row,true,user\.id\)\);return;/);
});
