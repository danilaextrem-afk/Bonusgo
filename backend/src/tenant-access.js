// Centralized tenant authorization: never accept tenant ownership from request bodies.
export function tenantId(value) {
 return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : null;
}
export function requireTenant(db, user, rawId) {
 if (!user || typeof user.id !== 'string') return null;
 const id = tenantId(rawId);
 if (!id) return null;
 return db.prepare('SELECT * FROM organizations WHERE id=? AND user_id=?').get(id,user.id) || null;
}
export function requireTenantReport(db, tenant, rawId) {
 if (!tenant) return null;
 const id=tenantId(rawId);
 if (!id) return null;
 return db.prepare('SELECT * FROM reports WHERE id=? AND org_id=?').get(id,tenant.id) || null;
}
