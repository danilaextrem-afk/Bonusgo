import test from 'node:test';
import assert from 'node:assert/strict';
import {parseYdbConfig,buildYdbWhoamiArgs,safeYdbReport} from '../scripts/ydb-config.mjs';
const endpoint = 'grpcs://ydb.serverless.yandexcloud.net:2135';
const database = '/ru-central1/b1gexampleproject/etnexampledatabase';
const uri = endpoint+'/?database='+database;
const config = (extra={}) => parseYdbConfig({YDB_CONNECTION_STRING:uri,...extra});
test('understands URL sent by user (synthetic IDs) without contacting network',()=>{
 const c=config(); assert.equal(c.database,database);assert.equal(c.endpoint,endpoint);
 assert.equal(c.authMode,'not-configured');
});
test('accepts endpoint and database as separate variables',()=>assert.equal(parseYdbConfig({YDB_ENDPOINT:endpoint,YDB_DATABASE:database}).database,database));
test('rejects mixed configuration',()=>assert.throws(()=>config({YDB_ENDPOINT:endpoint}),/один способ/));
test('rejects an unencrypted connection, wrong host and wrong port',()=>{
 for(const u of [uri.replace('grpcs:','grpc:'),uri.replace('ydb.serverless.yandexcloud.net','evil.example'),uri.replace('2135','9999')])
  assert.throws(()=>parseYdbConfig({YDB_CONNECTION_STRING:u}),/защищённый/);
});
test('rejects database path, user info, fragment or unexpected URL parameters',()=>{
 for(const u of [endpoint+'/?database=malformed',endpoint.replace('grpcs://','grpcs://admin@')+'/?database='+database,uri+'#abc',uri+'&secret=test'])
  assert.throws(()=>parseYdbConfig({YDB_CONNECTION_STRING:u}));
});
test('metadata auth and IAM token file cannot be combined',()=>assert.throws(()=>config({YDB_METADATA_CREDENTIALS:'1',YDB_IAM_TOKEN_FILE:'/tmp/token'}),/один способ/));
test('metadata CLI probe uses credentials from runtime, not hardcoded keys',()=>{
 const c=config({YDB_METADATA_CREDENTIALS:'1'});const args=buildYdbWhoamiArgs(c);
 assert.deepEqual(args,['--endpoint',endpoint,'--database',database,'--use-metadata-credentials','discovery','whoami']);
});
test('token file CLI probe passes path as separate argument, not shell text',()=>{
 const c=config({YDB_IAM_TOKEN_FILE:'/tmp/private/iam.txt'});
 assert.deepEqual(buildYdbWhoamiArgs(c).slice(-4),['--iam-token-file','/tmp/private/iam.txt','discovery','whoami']);
});
test('live probe fails closed without authentication',()=>assert.throws(()=>buildYdbWhoamiArgs(config()),/Нет авторизации/));
test('summary never exposes database IDs or token-file path',()=>{
 const c=config({YDB_IAM_TOKEN_FILE:'/secrets/yandex-iam.txt'}),summary=JSON.stringify(safeYdbReport(c));
 assert.doesNotMatch(summary,/b1gexampleproject|etnexampledatabase|yandex-iam.txt/);
 assert.match(summary,/connected":false/);
});
