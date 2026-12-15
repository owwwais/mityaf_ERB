import { and, asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { sumOf } from "@/db/helpers";
import { activityLog, clientActivities, clients, partners, payments, projects, quotes, subscriptions, tickets, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { buildTimeline } from "./timeline";

export async function listClients() {
  await requireUser();
  const db = await getDb();
  const rows = await db
    .select({ client: clients, ownerName: partners.name })
    .from(clients)
    .leftJoin(partners, eq(clients.ownerId, partners.id))
    .orderBy(desc(clients.createdAt));
  return rows.map((r) => ({ ...r.client, ownerName: r.ownerName }));
}

export type ClientRow = Awaited<ReturnType<typeof listClients>>[number];

export async function clientOptions() {
  await requireUser();
  const db = await getDb();
  const rows = await db.select({ id: clients.id, name: clients.name }).from(clients).orderBy(asc(clients.name));
  return rows.map((c) => ({ value: c.id, label: c.name }));
}

export async function getClient(id: string) {
  await requireUser();
  const db = await getDb();
  const [row] = await db.select().from(clients).where(eq(clients.id, id)).limit(1);
  return row ?? null;
}

/** صفحة العميل: بياناته، وكل ما يخصه من عروض ومشاريع ودفعات واشتراكات ودعم، وخطه الزمني. */
export async function getClientDetail(id: string) {
  await requireUser();
  const db = await getDb();
  const [row] = await db
    .select({ client: clients, ownerName: partners.name })
    .from(clients)
    .leftJoin(partners, eq(clients.ownerId, partners.id))
    .where(eq(clients.id, id))
    .limit(1);
  if (!row) return null;
  const client = { ...row.client, ownerName: row.ownerName };

  const [activities, stageLog, quoteRows, projectRows, paymentRows, subscriptionRows, ticketRows, paidByProject] = await Promise.all([
    db
      .select({ id: clientActivities.id, kind: clientActivities.kind, date: clientActivities.date, summary: clientActivities.summary, createdAt: clientActivities.createdAt, userName: users.name })
      .from(clientActivities)
      .leftJoin(users, eq(clientActivities.userId, users.id))
      .where(eq(clientActivities.clientId, id))
      .orderBy(desc(clientActivities.date)),
    db
      .select({ id: activityLog.id, summary: activityLog.summary, actorName: activityLog.actorName, createdAt: activityLog.createdAt })
      .from(activityLog)
      .where(and(eq(activityLog.entity, "client"), eq(activityLog.entityId, id), eq(activityLog.action, "status"))),
    db.select().from(quotes).where(eq(quotes.clientId, id)).orderBy(desc(quotes.createdAt)),
    db.select().from(projects).where(eq(projects.clientId, id)).orderBy(desc(projects.createdAt)),
    db
      .select({ id: payments.id, date: payments.date, amount: payments.amount, projectName: projects.name, createdAt: payments.createdAt })
      .from(payments)
      .leftJoin(projects, eq(payments.projectId, projects.id))
      .where(eq(payments.clientId, id))
      .orderBy(desc(payments.date)),
    db.select().from(subscriptions).where(eq(subscriptions.clientId, id)).orderBy(desc(subscriptions.createdAt)),
    db.select().from(tickets).where(eq(tickets.clientId, id)).orderBy(desc(tickets.openedAt)),
    db.select({ id: payments.projectId, total: sumOf(payments.amount) }).from(payments).where(eq(payments.clientId, id)).groupBy(payments.projectId),
  ]);

  const collected = paymentRows.reduce((s, p) => s + p.amount, 0);
  const paid = new Map(paidByProject.map((r) => [r.id, r.total]));
  const timeline = buildTimeline({
    client,
    activities,
    stageLog,
    quotes: quoteRows,
    projects: projectRows,
    payments: paymentRows,
    tickets: ticketRows,
  });
  const lastContact = activities[0]?.date ?? null;
  return {
    client,
    timeline,
    quotes: quoteRows,
    projects: projectRows.map((p) => ({ ...p, collected: paid.get(p.id) ?? 0 })),
    subscriptions: subscriptionRows,
    tickets: ticketRows,
    collected,
    lastContact,
  };
}

/** ما تحتاجه معاينة الاستيراد: العملاء الحاليون لكشف التكرار، والشركاء لمطابقة «المسؤول». */
export async function importContext() {
  await requireUser();
  const db = await getDb();
  const [existing, partnerRows] = await Promise.all([
    db.select({ id: clients.id, name: clients.name, email: clients.email, phone: clients.phone }).from(clients),
    db.select({ id: partners.id, name: partners.name }).from(partners).orderBy(asc(partners.sort)),
  ]);
  return { existing, partners: partnerRows };
}
