import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { clients, partners, projects, tickets } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSettings } from "../core/queries";
import { computeSla, summarize } from "./sla";

/** كل الطلبات مع مهلتها محسوبة الآن: المفتوح الأقرب للتأخر أولاً، ثم المحلول الأحدث. */
export async function listTickets() {
  await requireUser();
  const db = await getDb();
  const [settings, rows] = await Promise.all([
    getSettings(),
    db
      .select({ ticket: tickets, clientName: clients.name, projectName: projects.name, assigneeName: partners.name })
      .from(tickets)
      .leftJoin(clients, eq(tickets.clientId, clients.id))
      .leftJoin(projects, eq(tickets.projectId, projects.id))
      .leftJoin(partners, eq(tickets.assigneeId, partners.id))
      .orderBy(desc(tickets.openedAt)),
  ]);
  const now = new Date();
  const list = rows.map((r) => ({ ...r.ticket, clientName: r.clientName, projectName: r.projectName, assigneeName: r.assigneeName, sla: computeSla(r.ticket, settings.slaHours, now) }));
  const openFirst = (t: (typeof list)[number]) => (t.resolvedAt ? 1 : 0);
  list.sort((a, b) => openFirst(a) - openFirst(b) || (a.resolvedAt ? b.resolvedAt!.getTime() - a.resolvedAt.getTime() : a.sla.dueAt.getTime() - b.sla.dueAt.getTime()));
  return { tickets: list, summary: summarize(rows.map((r) => r.ticket), settings.slaHours, now), slaHours: settings.slaHours };
}

export type TicketRow = Awaited<ReturnType<typeof listTickets>>["tickets"][number];
