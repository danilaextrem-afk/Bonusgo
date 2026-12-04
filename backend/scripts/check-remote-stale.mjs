// Parse the read-only AWS CLI sync --dryrun --delete inventory.
// Never perform deletion; reject publication if old files would remain.
export function staleObjects(output) {
  return output.split(/\r?\n/).filter(line => /^\s*\(dryrun\)\s+delete:\s+s3:\/\//i.test(line));
}
export function validatePreflight(output) {
  const stale = staleObjects(output);
  if (stale.length) throw new Error(`Remote bucket contains ${stale.length} stale object(s):\n${stale.join('\n')}\nClean them manually after reviewing; this script NEVER deletes remote objects.`);
  return true;
}
