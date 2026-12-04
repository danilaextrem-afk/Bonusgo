import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
const script=path.resolve('scripts/deploy-yandex-static.sh');
async function withStub(fn){
 const dir=await mkdtemp(path.join(os.tmpdir(),'sg-aws-stub-'));
 try {
  await writeFile(path.join(dir,'aws'),'#!/bin/sh\nprintf "%s\\n" "$*"\n',{mode:0o755});
  await fn({...process.env,PATH:`${dir}:${process.env.PATH}`});
 } finally {await rm(dir,{recursive:true,force:true});}
}
const run=(args,env)=>spawnSync('bash',[script,...args],{cwd:path.dirname(path.dirname(script)),encoding:'utf8',env});
test('deployment rejects generic bucket names before AWS access',async()=>withStub(env=>{
 const r=run(['customer-finances','--publish'],{...env,SELLERGUARD_PUBLISH_CONFIRM:'customer-finances'});
 assert.equal(r.status,2);assert.match(r.stderr,/sellerguard-/);assert.doesNotMatch(r.stdout,/s3 sync/);
}));
test('deployment rejects unexpected extra arguments',async()=>withStub(env=>{
 const r=run(['sellerguard-public-demo','--publish','--delete'],env);
 assert.equal(r.status,2);assert.match(r.stderr,/аргументов/);
}));
test('deployment fails closed when confirmation missing',async()=>withStub(env=>{
 const r=run(['sellerguard-public-demo','--publish'],{...env,SELLERGUARD_PUBLISH_CONFIRM:''});
 assert.equal(r.status,4);assert.match(r.stderr,/Публикация запрещена/);
}));
test('deployment defaults to dry run and never uses delete',async()=>withStub(env=>{
 const r=run(['sellerguard-public-demo'],env);
 assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/--dryrun/);assert.doesNotMatch(r.stdout,/--delete/);
}));
