import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
test('explicit YDB storage mode fails closed rather than silently writing SQLite',()=>{
 const fakeSecret='SUPPLIED_KEY_MUST_NEVER_APPEAR_IN_LOGS';
 const run=spawnSync(process.execPath,['server.js'],{cwd:root,encoding:'utf8',timeout:4000,env:{...process.env,STORAGE_PROVIDER:'ydb',YDB_CONNECTION_STRING:'grpcs://ydb.serverless.yandexcloud.net:2135/?database=/ru-central1/test/test',FAKE_SECRET:fakeSecret}});
 assert.notEqual(run.status,0);
 assert.match(run.stderr,/пока не поддерживается/);
 assert.equal(run.stderr.includes(fakeSecret),false);
});
