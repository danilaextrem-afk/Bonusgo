import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const dir=await mkdtemp(path.join(os.tmpdir(),'sg-json-boundary-'));
process.env.DB_PATH=path.join(dir,'db.sqlite');
process.env.NODE_ENV='test';
const {server,db}=await import('../server.js');
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
after(async()=>{await new Promise(resolve=>server.close(resolve));db.close();await rm(dir,{recursive:true,force:true});});
const send=async(bytes,contentType='application/json')=>fetch(base+'/api/auth/register',{method:'POST',headers:{'content-type':contentType},body:bytes});
test('rejects malformed UTF-8 rather than replacing bytes in identity fields',async()=>{
 const bytes=Buffer.concat([Buffer.from('{"email":"a'),Buffer.from([0xc3,0x28]),Buffer.from('@example.org","password":"longpassword123"}')]);
 const r=await send(bytes);assert.equal(r.status,400);assert.match((await r.json()).error,/UTF-8/);
});
test('rejects wrong JSON content type before processing credentials',async()=>{
 const r=await send('{"email":"a@example.org","password":"longpassword123"}','text/plain');assert.equal(r.status,415);
});
test('accepts JSON with a valid UTF-8 Cyrillic email',async()=>{
 const r=await send(JSON.stringify({email:'тест@example.org',password:'longpassword123'}),'application/json; charset=utf-8');assert.equal(r.status,201);
});
test('rejects array JSON instead of object',async()=>{
 const r=await send('[]');assert.equal(r.status,400);
});
