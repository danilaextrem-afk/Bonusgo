import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-session-http-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true});});
const password='P@ssw0rd_for_test_2026!';
async function request(route,method='GET',cookie='',body){const response=await fetch(base+route,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const raw=await response.text();return {status:response.status,data:raw?JSON.parse(raw):null,cookie:response.headers.get('set-cookie')};}
async function account(email){assert.equal((await request('/api/auth/register','POST','',{email,password})).status,201);return login(email);}
async function login(email,pass=password){const r=await request('/api/auth/login','POST','',{email,password:pass});assert.equal(r.status,200);return r.cookie.split(';')[0];}
const alice=await account('lifecycle-alice@example.org');const alice2=await login('lifecycle-alice@example.org');const bob=await account('lifecycle-bob@example.org');
test('revoke other sessions preserves current and unrelated user',async()=>{const r=await request('/api/security/revoke-other-sessions','POST',alice,{password});assert.equal(r.status,200);assert.equal(r.data.revoked,1);assert.equal((await request('/api/me','GET',alice)).status,200);assert.equal((await request('/api/me','GET',alice2)).status,401);assert.equal((await request('/api/me','GET',bob)).status,200);});
test('expired session is rejected over HTTP at expiry boundary',async()=>{const token=alice.slice('sg_session='.length);const hashed=crypto.createHash('sha256').update(token).digest('hex');db.prepare('UPDATE sessions SET expires=? WHERE token_hash=?').run(Date.now()-1,hashed);assert.equal((await request('/api/me','GET',alice)).status,401);assert.equal((await request('/api/me','GET',bob)).status,200);});
test('logout revokes only selected session and clears cookie',async()=>{const fresh=await login('lifecycle-alice@example.org');const r=await request('/api/auth/logout','POST',fresh,{});assert.equal(r.status,200);assert.match(r.cookie,/Max-Age=0/);assert.equal((await request('/api/me','GET',fresh)).status,401);assert.equal((await request('/api/me','GET',bob)).status,200);});
