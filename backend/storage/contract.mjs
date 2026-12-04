/** Offline storage boundary for future YDB migration. No network calls or credentials. */
export const STORAGE_OPERATIONS = Object.freeze([
  'getUserBySession', 'createUser', 'createSession', 'deleteSession',
  'listOrganizations', 'createOrganization', 'getOrganizationForUser',
  'listReports', 'getReportForOrganization', 'createReport',
  'setReportReview', 'listReportReviews', 'appendAuditEvent',
  'exportAccountData', 'deleteAccountData'
]);
export const STORAGE_REQUIREMENTS = Object.freeze({
  tenantIsolation: 'Every organization-scoped operation MUST bind orgId and verify membership',
  atomicWrites: 'Multi-table writes MUST commit or roll back as a unit',
  idempotency: 'Imports MUST enforce fingerprint uniqueness per organization',
  deletion: 'Account deletion MUST remove all tenant-linked data',
  pagination: 'List operations MUST have deterministic order and bounded limits',
  credentials: 'Never expose secrets, endpoints or database paths in client bundles',
});
export function assertStorageAdapter(adapter) {
  if (!adapter || typeof adapter !== 'object') throw new TypeError('Storage adapter must be an object');
  const missing = STORAGE_OPERATIONS.filter(name => typeof adapter[name] !== 'function');
  if (missing.length) throw new TypeError(`Incomplete storage adapter: ${missing.join(', ')}`);
  return adapter;
}
export function selectStorageProvider(env = process.env) {
  const provider = env.STORAGE_PROVIDER || 'sqlite';
  if (provider === 'sqlite') return 'sqlite';
  if (provider === 'ydb') throw new Error('STORAGE_PROVIDER=ydb пока не поддерживается сервером SELLERGUARD. Подключение к YDB не заменяет миграцию схемы и запросов SQLite.');
  throw new Error('Unsupported STORAGE_PROVIDER (expected sqlite or ydb)');
}
