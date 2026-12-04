import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-password-http-'));
process.env.DB_PATH=path.join(dir,'test.sqlite');process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true});});
const oldPassword='Initial_password_2026!';const newPassword='Rotated_password_2026!';
async function req(route,method='GET',cookie='',body){const response=await fetch(base+route,{method,headers:{...(cookie?{cookie}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const raw=await response.text();return {status:response.status,data:raw?JSON.parse(raw):null,cookie:response.headers.get('set-cookie')};}
async function login(email,password){const r=await req('/api/auth/login','POST','',{email,password});return {status:r.status,cookie:r.cookie?.split(';')[0]};}
const email='password-rotation@example.org';
assert.equal((await req('/api/auth/register','POST','',{email,password:oldPassword})).status,201);
const first=await login(email,oldPassword);const second=await login(email,oldPassword);
assert.equal(first.status,200);assert.equal(second.status,200);
test('incorrect current password cannot rotate credentials or revoke sessions',async()=>{const r=await req('/api/security/change-password','POST',first.cookie,{currentPassword:'Wrong_password_2026!',newPassword});assert.equal(r.status,403);assert.equal((await req('/api/me','GET',second.cookie)).status,200);});
test('password rotation revokes other sessions but preserves current session',async()=>{const r=await req('/api/security/change-password','POST',first.cookie,{currentPassword:oldPassword,newPassword});assert.equal(r.status,200);assert.equal(r.data.otherSessionsRevoked,true);assert.equal((await req('/api/me','GET',first.cookie)).status,200);assert.equal((await req('/api/me','GET',second.cookie)).status,401);});
test('old credentials fail and new credentials succeed after rotation',async()=>{assert.equal((await login(email,oldPassword)).status,401);const fresh=await login(email,newPassword);assert.equal(fresh.status,200);assert.equal((await req('/api/me','GET',fresh.cookie)).status,200);});
test('malformed and unknown session cookies never authorize access',async()=>{for(const cookie of ['sg_session=not-a-token','sg_session='+('0'.repeat(64)),'sg_session='+('f'.repeat(64))]){const r=await req('/api/me','GET',cookie);assert.equal(r.status,401);}});
