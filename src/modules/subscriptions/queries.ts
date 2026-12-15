import { desc, eq, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { sumOf } from "@/db/helpers";
import { clients, payments, projects, services, subscriptions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import { billingState, recurringRevenue } from "./billing";

const ORDER = { overdue: 0, due_soon: 1, ok: 2, trial: 3, inactive: 4 } as const;

/** الاشتراكات مع ما دُفع منها وحالة فوترتها، المتأخر أولاً. */
export async function listSubscriptions() {
  await requireUser();
  const db = await getDb();
  const [rows, paid] = await Promise.all([
    db
      .select({
        sub: subscriptions,
        clientName: clients.name,
        serviceName: services.name,
        projectName: projects.name,
      })
      .from(subscriptions)
      .leftJoin(clients, eq(subscriptions.clientId, clients.id))
      .leftJoin(services, eq(subscriptions.serviceId, services.id))
      .leftJoin(projects, eq(subscriptions.projectId, projects.id))
      .orderBy(desc(subscriptions.createdAt)),
    db
      .select({ id: payments.subscriptionId, total: sumOf(payments.amount) })
      .from(payments)
      .where(isNotNull(payments.subscriptionId))
      .groupBy(payments.subscriptionId),
  ]);
  const paidBy = new Map(paid.map((r) => [r.id, r.total]));
  const today = todayISO();
  return rows
    .map(({ sub, clientName, serviceName, projectName }) => {
      const paidTotal = paidBy.get(sub.id) ?? 0;
      return { ...sub, clientName, serviceName, projectName, paidTotal, billing: billingState(sub, paidTotal, today) };
    })
    .sort((a, b) => ORDER[a.billing.state] - ORDER[b.billing.state] || (a.billing.nextDue ?? "9").localeCompare(b.billing.nextDue ?? "9"));
}

export type SubscriptionRow = Awaited<ReturnType<typeof listSubscriptions>>[number];

export async function subscriptionSummary() {
  const rows = await listSubscriptions();
  const { mrr, arr } = recurringRevenue(rows);
  const byProduct = new Map<string, { key: string; label: string; value: number }>();
  for (const r of rows.filter((x) => x.status === "active")) {
    const key = r.serviceId ?? "none";
    const entry = byProduct.get(key) ?? { key, label: r.serviceName ?? (r.plan || "بلا منتج"), value: 0 };
    entry.value += r.cycle === "yearly" ? r.amount / 12 : r.amount;
    byProduct.set(key, entry);
  }
  const overdue = rows.filter((r) => r.billing.state === "overdue");
  return {
    rows,
    mrr,
    arr,
    active: rows.filter((r) => r.status === "active").length,
    trial: rows.filter((r) => r.billing.state === "trial").length,
    overdue,
    overdueTotal: overdue.reduce((s, r) => s + r.billing.amountDue, 0),
    dueSoon: rows.filter((r) => r.billing.state === "due_soon"),
    byProduct: [...byProduct.values()].sort((a, b) => b.value - a.value),
  };
}
