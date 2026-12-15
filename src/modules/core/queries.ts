import { cache } from "react";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { activityLog, partners, settings, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { ensureDefaults } from "./defaults";

export const getSettings = cache(async () => {
  await requireUser();
  const db = await getDb();
  let [row] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  if (!row) {
    await ensureDefaults(db);
    [row] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  }
  return row;
});

export const listPartners = cache(async (opts: { includeInactive?: boolean } = {}) => {
  await requireUser();
  const db = await getDb();
  const rows = await db.select().from(partners).orderBy(asc(partners.sort), asc(partners.createdAt));
  return opts.includeInactive ? rows : rows.filter((p) => p.active);
});

export async function listUsers() {
  await requireUser();
  const db = await getDb();
  return db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, partnerId: users.partnerId })
    .from(users)
    .orderBy(asc(users.createdAt));
}

export const partnerOptions = (rows: { id: string; name: string }[]) => rows.map((p) => ({ value: p.id, label: p.name }));

// ───────────────────────── سجل النشاط ─────────────────────────

export const ACTIVITY_PAGE = 50;

/** أحدث الأحداث أولاً، مع تصفية بالنوع أو الشخص. يجلب صفاً زائداً ليعرف إن كان هناك المزيد. */
export async function listActivity(opts: { entity?: string; userId?: string; limit?: number } = {}) {
  await requireUser();
  const db = await getDb();
  const limit = Math.min(Math.max(opts.limit ?? ACTIVITY_PAGE, 1), 1000);
  const filters = [opts.entity ? eq(activityLog.entity, opts.entity) : undefined, opts.userId ? eq(activityLog.userId, opts.userId) : undefined].filter(
    (f) => f !== undefined,
  );
  const rows = await db
    .select({
      id: activityLog.id,
      userId: activityLog.userId,
      actorName: activityLog.actorName,
      action: activityLog.action,
      entity: activityLog.entity,
      summary: activityLog.summary,
      amount: activityLog.amount,
      restoredAt: activityLog.restoredAt,
      createdAt: activityLog.createdAt,
      hasSnapshot: sql<boolean>`${activityLog.snapshot} is not null`,
    })
    .from(activityLog)
    .where(filters.length ? and(...filters) : undefined)
    .orderBy(desc(activityLog.createdAt))
    .limit(limit + 1);
  return { rows: rows.slice(0, limit), hasMore: rows.length > limit };
}
