// The administrator's tools: a summary, people, shared wishes, products and prices, orders,
// access grants and the activity log. Every route needs a signed-in administrator, and every change
// is written to the activity log with who did it. There is no way to become an administrator
// through the website: accounts are promoted with the command line tool on the server (server/cli.ts).

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { COLLECTION_BY_ID } from '../../shared/collections.ts';
import { A } from '../app-types.ts';
import { audit } from '../audit.ts';
import { sellerDetailsMissing } from '../config.ts';
import { grantCollection, revokeCollection } from '../entitlements.ts';
import type { Ctx, Router } from '../http.ts';
import { E } from '../http.ts';
import { publicUrl } from './publications.ts';

const likeEscape = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);
const limitOf = (ctx: Ctx, def = 100, max = 200): number => {
  const n = Number(ctx.query('limit') ?? def);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, max) : def;
};

function userByEmail(ctx: Ctx, email: string): { principal_id: string; email: string } {
  const u = ctx.db.get<{ principal_id: string; email: string }>('SELECT principal_id, email FROM users WHERE email = ? AND disabled_at IS NULL', email.trim().toLowerCase());
  if (!u) throw E.notFound('No active account has that email address.');
  return u;
}

export function installAdmin(router: Router): void {
  const admin = { auth: 'admin' as const };

  router.get(
    '/api/admin/summary',
    (ctx) => {
      const db = ctx.db;
      const n = (sql: string, ...p: (string | number)[]): number => db.get<{ n: number }>(sql, ...p)?.n ?? 0;
      const now = Date.now();
      const app = A(ctx);
      return {
        users: n('SELECT COUNT(*) AS n FROM users WHERE disabled_at IS NULL'),
        admins: n("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled_at IS NULL"),
        // guests someone can still reach: abandoned ones are erased by the housekeeping run
        guests: n("SELECT COUNT(*) AS n FROM principals p WHERE p.kind = 'guest' AND EXISTS (SELECT 1 FROM sessions s WHERE s.principal_id = p.id AND s.expires_at > ?)", now),
        projects: n('SELECT COUNT(*) AS n FROM projects WHERE deleted_at IS NULL'),
        pictures: n('SELECT COUNT(*) AS n FROM media WHERE deleted_at IS NULL'),
        publications: {
          active: n("SELECT COUNT(*) AS n FROM publications WHERE status = 'active' AND (expires_at IS NULL OR expires_at > ?)", now),
          total: n("SELECT COUNT(*) AS n FROM publications WHERE status <> 'revoked'"),
        },
        orders: {
          paid: n("SELECT COUNT(*) AS n FROM orders WHERE status = 'paid'"),
          pending: n("SELECT COUNT(*) AS n FROM orders WHERE status = 'pending'"),
          failed: n("SELECT COUNT(*) AS n FROM orders WHERE status = 'failed'"),
          total: n('SELECT COUNT(*) AS n FROM orders'),
        },
        // simulated orders never count as money
        revenuePaise: n("SELECT COALESCE(SUM(o.total_paise), 0) AS n FROM orders o WHERE o.status = 'paid' AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.simulated = 1)"),
        simulatedPaise: n("SELECT COALESCE(SUM(o.total_paise), 0) AS n FROM orders o WHERE o.status = 'paid' AND EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.simulated = 1)"),
        videos: { done: n("SELECT COUNT(*) AS n FROM render_jobs WHERE status = 'done'"), failed: n("SELECT COUNT(*) AS n FROM render_jobs WHERE status = 'failed'") },
        payments: { provider: app.payments.providerId, simulated: app.payments.simulated, canPurchase: app.payments.canPurchase },
        // settings that still hold the placeholder text receipts print for the seller
        seller: { missing: sellerDetailsMissing(ctx.cfg.merchant) },
        rendering: app.render.capability(),
        environment: ctx.cfg.isProd ? 'production' : 'development',
        baseUrl: ctx.cfg.baseUrl,
        generatedAt: now,
      };
    },
    admin,
  );

  // ---- people -----------------------------------------------------------------------------------------
  router.get(
    '/api/admin/users',
    (ctx) => {
      const q = (ctx.query('q') ?? '').trim().toLowerCase();
      const rows = ctx.db.all<{ id: string; email: string; display_name: string; role: string; created_at: number; disabled_at: number | null; projects: number }>(
        `SELECT p.id, u.email, u.display_name, u.role, u.created_at, u.disabled_at,
                (SELECT COUNT(*) FROM projects WHERE owner_id = p.id AND deleted_at IS NULL) AS projects
           FROM users u JOIN principals p ON p.id = u.principal_id
          WHERE u.email LIKE ? ESCAPE '\\'
          ORDER BY u.created_at DESC LIMIT ?`,
        `%${likeEscape(q)}%`,
        limitOf(ctx),
      );
      return { users: rows.map((r) => ({ id: r.id, email: r.email, displayName: r.display_name, role: r.role, createdAt: r.created_at, disabledAt: r.disabled_at, projects: r.projects })) };
    },
    admin,
  );

  const setDisabled = (disable: boolean) => (ctx: Ctx) => {
    const id = ctx.params.id as string;
    const target = ctx.db.get<{ role: string; disabled_at: number | null }>('SELECT role, disabled_at FROM users WHERE principal_id = ?', id);
    if (!target) throw E.notFound('That account does not exist.');
    if (disable) {
      if (id === ctx.principal!.id) throw E.conflict('You cannot disable your own account.');
      if (target.role === 'admin') {
        const others = ctx.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled_at IS NULL AND principal_id <> ?", id)?.n ?? 0;
        if (others === 0) throw E.conflict('This is the last active administrator. Create another one before disabling it.');
      }
      ctx.db.tx(() => {
        ctx.db.run('UPDATE users SET disabled_at = ? WHERE principal_id = ? AND disabled_at IS NULL', Date.now(), id);
        ctx.db.run('DELETE FROM sessions WHERE principal_id = ?', id);
      });
    } else {
      ctx.db.run('UPDATE users SET disabled_at = NULL WHERE principal_id = ?', id);
    }
    audit(ctx.db, ctx.cfg.secret, ctx, { action: disable ? 'admin.user_disabled' : 'admin.user_enabled', targetType: 'user', targetId: id });
    return { ok: true };
  };
  router.post('/api/admin/users/:id/disable', setDisabled(true), admin);
  router.post('/api/admin/users/:id/enable', setDisabled(false), admin);

  // ---- shared wishes ----------------------------------------------------------------------------------------------
  router.get(
    '/api/admin/publications',
    (ctx) => {
      const status = ctx.query('status');
      const now = Date.now();
      // a link past its expiry is "expired" here too, even before the housekeeping run records it
      const rows = ctx.db.all<{ id: string; public_id: string; title: string; status: string; published_at: number; expires_at: number | null; views: number; owner_id: string; email: string | null; revoked_reason: string | null }>(
        `SELECT p.id, p.public_id, p.title, p.status, p.published_at, p.expires_at, p.views, p.owner_id, u.email, p.revoked_reason
           FROM publications p LEFT JOIN users u ON u.principal_id = p.owner_id
          WHERE (? IS NULL OR (CASE WHEN p.status = 'active' AND p.expires_at IS NOT NULL AND p.expires_at <= ? THEN 'expired' ELSE p.status END) = ?)
          ORDER BY p.published_at DESC LIMIT ?`,
        status,
        now,
        status,
        limitOf(ctx),
      );
      return {
        publications: rows.map((r) => ({
          id: r.id,
          title: r.title,
          status: r.status === 'active' && r.expires_at !== null && r.expires_at <= Date.now() ? 'expired' : r.status,
          url: publicUrl(ctx, r.public_id),
          publishedAt: r.published_at,
          expiresAt: r.expires_at,
          views: r.views,
          ownerId: r.owner_id,
          ownerEmail: r.email,
          revokedReason: r.revoked_reason,
        })),
      };
    },
    admin,
  );

  router.post(
    '/api/admin/publications/:id/takedown',
    async (ctx) => {
      const body = await ctx.json(z.object({ reason: z.string().trim().min(3, 'Say why it is being taken down.').max(200) }));
      const r = ctx.db.get<{ id: string; status: string; preview_file: string | null }>('SELECT id, status, preview_file FROM publications WHERE id = ?', ctx.params.id as string);
      if (!r) throw E.notFound('That shared wish does not exist.');
      ctx.db.run("UPDATE publications SET status = 'revoked', revoked_at = ?, revoked_by = ?, revoked_reason = ?, preview_file = NULL WHERE id = ?", Date.now(), ctx.principal!.id, `Taken down by an administrator: ${body.reason}`, r.id);
      if (r.preview_file) rmSync(join(ctx.cfg.previewsDir, r.preview_file), { force: true });
      audit(ctx.db, ctx.cfg.secret, ctx, { action: 'admin.publication_takedown', targetType: 'publication', targetId: r.id, detail: { reason: body.reason } });
      return { ok: true };
    },
    admin,
  );

  // ---- products and prices ------------------------------------------------------------------------------------------
  interface ProductAdminRow {
    id: string;
    name: string;
    blurb: string;
    price_paise: number;
    category: string;
    collections: string;
    active: number;
    updated_at: number;
  }

  router.get(
    '/api/admin/products',
    (ctx) => {
      const rows = ctx.db.all<ProductAdminRow>('SELECT id, name, blurb, price_paise, category, collections, active, updated_at FROM products ORDER BY sort, name');
      return {
        products: rows.map((p) => ({
          id: p.id,
          name: p.name,
          blurb: p.blurb,
          pricePaise: p.price_paise,
          category: p.category,
          collections: JSON.parse(p.collections) as string[],
          active: !!p.active,
          updatedAt: p.updated_at,
          owners: ctx.db.get<{ n: number }>('SELECT COUNT(DISTINCT principal_id) AS n FROM entitlements WHERE product_id = ? AND revoked_at IS NULL', p.id)?.n ?? 0,
        })),
      };
    },
    admin,
  );

  router.patch(
    '/api/admin/products/:id',
    async (ctx) => {
      const body = await ctx.json(
        z.object({
          pricePaise: z.number().int('Enter the price in whole paise.').min(0).max(100_000_000).optional(),
          name: z.string().trim().min(1).max(80).optional(),
          blurb: z.string().trim().min(1).max(400).optional(),
          active: z.boolean().optional(),
        }),
      );
      const before = ctx.db.get<ProductAdminRow>('SELECT id, name, blurb, price_paise, category, collections, active, updated_at FROM products WHERE id = ?', ctx.params.id as string);
      if (!before) throw E.notFound('That product does not exist.');
      ctx.db.run(
        'UPDATE products SET price_paise = ?, name = ?, blurb = ?, active = ?, updated_at = ? WHERE id = ?',
        body.pricePaise ?? before.price_paise,
        body.name ?? before.name,
        body.blurb ?? before.blurb,
        body.active === undefined ? before.active : body.active,
        Date.now(),
        before.id,
      );
      audit(ctx.db, ctx.cfg.secret, ctx, {
        action: 'admin.product_updated',
        targetType: 'product',
        targetId: before.id,
        detail: { before: { pricePaise: before.price_paise, active: !!before.active, name: before.name }, after: { pricePaise: body.pricePaise ?? before.price_paise, active: body.active ?? !!before.active, name: body.name ?? before.name } },
      });
      return { ok: true };
    },
    admin,
  );

  // ---- orders ---------------------------------------------------------------------------------------------------------------
  router.get(
    '/api/admin/orders',
    (ctx) => {
      const status = ctx.query('status');
      const rows = ctx.db.all<{ id: string; status: string; total_paise: number; created_at: number; paid_at: number | null; receipt_no: string | null; email: string | null; items: number; simulated: number }>(
        `SELECT o.id, o.status, o.total_paise, o.created_at, o.paid_at, o.receipt_no, u.email,
                (SELECT COUNT(*) FROM order_items WHERE order_id = o.id) AS items,
                EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.simulated = 1) AS simulated
           FROM orders o LEFT JOIN users u ON u.principal_id = o.principal_id
          WHERE (? IS NULL OR o.status = ?)
          ORDER BY o.created_at DESC LIMIT ?`,
        status,
        status,
        limitOf(ctx),
      );
      return { orders: rows.map((o) => ({ id: o.id, status: o.status, totalPaise: o.total_paise, createdAt: o.created_at, paidAt: o.paid_at, receiptNo: o.receipt_no, email: o.email, items: o.items, simulated: !!o.simulated })) };
    },
    admin,
  );

  router.get(
    '/api/admin/payment-events',
    (ctx) => {
      const rows = ctx.db.all<{ id: number; provider: string; event_id: string; type: string; outcome: string; received_at: number }>('SELECT id, provider, event_id, type, outcome, received_at FROM payment_events ORDER BY id DESC LIMIT ?', limitOf(ctx, 50));
      return { events: rows.map((e) => ({ id: e.id, provider: e.provider, eventId: e.event_id, type: e.type, outcome: e.outcome, receivedAt: e.received_at })) };
    },
    admin,
  );

  // ---- access grants ----------------------------------------------------------------------------------------------------------
  const grantBody = z.object({ email: z.string().trim().toLowerCase().email().max(254), collectionId: z.string().min(1).max(60) });

  router.post(
    '/api/admin/entitlements',
    async (ctx) => {
      const body = await ctx.json(grantBody);
      if (!(body.collectionId in COLLECTION_BY_ID)) throw E.badRequest('That collection does not exist.');
      const u = userByEmail(ctx, body.email);
      const added = grantCollection(ctx.db, u.principal_id, body.collectionId, { source: 'admin' });
      audit(ctx.db, ctx.cfg.secret, ctx, { action: 'admin.entitlement_granted', targetType: 'user', targetId: u.principal_id, detail: { collectionId: body.collectionId, added } });
      return { ok: true, added };
    },
    admin,
  );

  router.post(
    '/api/admin/entitlements/revoke',
    async (ctx) => {
      const body = await ctx.json(grantBody);
      const u = userByEmail(ctx, body.email);
      const removed = revokeCollection(ctx.db, u.principal_id, body.collectionId);
      audit(ctx.db, ctx.cfg.secret, ctx, { action: 'admin.entitlement_revoked', targetType: 'user', targetId: u.principal_id, detail: { collectionId: body.collectionId, removed } });
      return { ok: true, removed };
    },
    admin,
  );

  // ---- the activity log ---------------------------------------------------------------------------------------------------------
  router.get(
    '/api/admin/audit',
    (ctx) => {
      const before = Number(ctx.query('before') ?? Number.MAX_SAFE_INTEGER);
      const prefix = (ctx.query('action') ?? '').trim();
      const limit = limitOf(ctx, 100);
      const rows = ctx.db.all<{ id: number; at: number; actor_id: string | null; actor_role: string | null; action: string; target_type: string | null; target_id: string | null; detail: string | null; ip_hash: string | null }>(
        `SELECT id, at, actor_id, actor_role, action, target_type, target_id, detail, ip_hash FROM audit_log
          WHERE id < ? AND action LIKE ? ESCAPE '\\' ORDER BY id DESC LIMIT ?`,
        Number.isFinite(before) ? before : Number.MAX_SAFE_INTEGER,
        `${likeEscape(prefix)}%`,
        limit,
      );
      const entries = rows.map((r) => {
        let detail: unknown = null;
        try {
          detail = r.detail ? JSON.parse(r.detail) : null;
        } catch {
          detail = r.detail;
        }
        return { id: r.id, at: r.at, actorId: r.actor_id, actorRole: r.actor_role, action: r.action, targetType: r.target_type, targetId: r.target_id, detail, ipTag: r.ip_hash };
      });
      return { entries, next: entries.length === limit ? (entries[entries.length - 1]?.id ?? null) : null };
    },
    admin,
  );
}
