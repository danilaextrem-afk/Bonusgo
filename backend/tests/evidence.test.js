import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyEvidence} from '../scripts/verify-evidence.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
test('offline evidence integrity verification and original file match',()=>{
 const csv=Buffer.from('ID;Сумма\nA;10');
 const snapshot={report:{originalFileSha256:hash(csv)},entries:[{line:2,difference:5}],reviewHistory:[]};
 const evidence={format:'sellerguard-analysis-evidence-v1',snapshot,snapshotSha256:hash(JSON.stringify(snapshot))};
 assert.deepEqual(verifyEvidence(evidence,csv),{ok:true,errors:[],sourceVerified:true});
 assert.equal(verifyEvidence(evidence).sourceVerified,null);
 assert.equal(verifyEvidence(evidence,Buffer.from('other')).ok,false);
 assert.equal(verifyEvidence({...evidence,snapshot:{...snapshot,entries:[]}}).ok,false);
});
