// Append-only audit trail for security- and money-relevant actions. Raw IP addresses are not
// stored; a keyed tag lets an admin tell whether two events came from the same address.

import type { Db } from './db.ts';
import type { Ctx } from './http.ts';
import { ipTag } from './security.ts';

export interface AuditEntry {
  action: string;
  targetType?: string;
  targetId?: string;
  detail?: Record<string, unknown>;
}

export function audit(db: Db, secret: string, ctx: Ctx | null, e: AuditEntry): void {
  const actor = ctx?.principal ?? null;
  db.run(
    'INSERT INTO audit_log (at, actor_id, actor_role, action, target_type, target_id, detail, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    Date.now(),
    actor?.id ?? null,
    actor ? (actor.role ?? actor.kind) : 'system',
    e.action,
    e.targetType ?? null,
    e.targetId ?? null,
    e.detail ? JSON.stringify(e.detail).slice(0, 4000) : null,
    ctx ? ipTag(secret, ctx.ip) : null,
  );
}
