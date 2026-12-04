import test from 'node:test';
import assert from 'node:assert/strict';
import { staleObjects, validatePreflight } from '../scripts/check-remote-stale.mjs';

test('rejects stale objects detected by AWS dry-run deletion preview', () => {
  const log = '(dryrun) upload: ./index.html to s3://sellerguard-demo/index.html\n(dryrun) delete: s3://sellerguard-demo/old.html';
  assert.equal(staleObjects(log).length, 1);
  assert.throws(() => validatePreflight(log), /stale object/);
});
test('accepts empty and upload-only previews', () => {
  assert.equal(validatePreflight(''), true);
  assert.equal(validatePreflight('(dryrun) upload: ./index.html to s3://sellerguard-demo/index.html'), true);
});
test('does not misinterpret filenames containing delete', () => {
  assert.equal(staleObjects('(dryrun) upload: ./delete.html to s3://sellerguard-demo/delete.html').length, 0);
});
