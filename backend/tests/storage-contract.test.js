import test from 'node:test';
import assert from 'node:assert/strict';
import {STORAGE_OPERATIONS, STORAGE_REQUIREMENTS, assertStorageAdapter, selectStorageProvider} from '../storage/contract.mjs';
test('SQLite remains the explicit and default backend',()=>{assert.equal(selectStorageProvider({}),'sqlite');assert.equal(selectStorageProvider({STORAGE_PROVIDER:'sqlite'}),'sqlite');});
test('YDB remains fail-closed without adapter',()=>assert.throws(()=>selectStorageProvider({STORAGE_PROVIDER:'ydb'}),/пока не поддерживается/));
test('unknown backend fails closed',()=>assert.throws(()=>selectStorageProvider({STORAGE_PROVIDER:'memory'}),/Unsupported/));
test('contract requires every operation',()=>{assert.throws(()=>assertStorageAdapter({}),/Incomplete/);const complete=Object.fromEntries(STORAGE_OPERATIONS.map(k=>[k,async()=>{}]));assert.equal(assertStorageAdapter(complete),complete);delete complete.deleteAccountData;assert.throws(()=>assertStorageAdapter(complete),/deleteAccountData/);});
test('contract covers tenant, transaction, deletion, idempotency and credentials',()=>{for(const key of ['tenantIsolation','atomicWrites','deletion','idempotency','credentials'])assert.ok(STORAGE_REQUIREMENTS[key]);});
