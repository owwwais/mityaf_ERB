import { and, count, desc, eq, gte, inArray, lt, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { approvals, expenses, quotes, timeLogs, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { addDays, todayISO, weekStart } from "@/lib/format";
import { listPartners } from "../core/queries";
import { getPricingContext } from "../pricing/queries";
import { latestApprovals, quoteGate } from "./gate";
import { APPROVAL_REASONS, canDecide, type ApprovalReason, type GateState } from "./rules";
import { LOAD_RULES, partnerLoads } from "./workload";

const reasonLabels = (reasons: ApprovalReason[]) => reasons.map((r) => APPROVAL_REASONS[r] ?? r);

async function otherUsersCount(userId: string): Promise<number> {
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(users).where(ne(users.id, userId));
  return n;
}

export type InboxItem = Awaited<ReturnType<typeof approvalInbox>>["forMe"][number];

/**
 * صندوق الموافقات: ما ينتظر قرارك، وما طلبته أنت وينتظر شريكك، وآخر ما حُسم خلال 30 يوماً.
 * طلبات سجلات حُذفت، أو عروض قُبلت، لا تظهر.
 */
export async function approvalInbox() {
  const user = await requireUser();
  const db = await getDb();
  const requester = alias(users, "requester");
  const decider = alias(users, "decider");
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [rows, others] = await Promise.all([
    db
      .select({
        id: approvals.id,
        kind: approvals.kind,
        entityId: approvals.entityId,
        summary: approvals.summary,
        amount: approvals.amount,
        reasons: approvals.reasons,
        status: approvals.status,
        requestNote: approvals.requestNote,
        decisionNote: approvals.decisionNote,
        requestedBy: approvals.requestedBy,
        requesterName: requester.name,
        deciderName: decider.name,
        createdAt: approvals.createdAt,
        decidedAt: approvals.decidedAt,
      })
      .from(approvals)
      .leftJoin(requester, eq(requester.id, approvals.requestedBy))
      .leftJoin(decider, eq(decider.id, approvals.decidedBy))
      .where(or(eq(approvals.status, "pending"), gte(approvals.decidedAt, since)))
      .orderBy(desc(approvals.createdAt))
      .limit(100),
    otherUsersCount(user.id),
  ]);

  const quoteIds = rows.filter((r) => r.kind === "quote").map((r) => r.entityId);
  const expenseIds = rows.filter((r) => r.kind === "expense").map((r) => r.entityId);
  const [qs, es] = await Promise.all([
    quoteIds.length ? db.select({ id: quotes.id, status: quotes.status }).from(quotes).where(inArray(quotes.id, quoteIds)) : [],
    expenseIds.length ? db.select({ id: expenses.id, date: expenses.date }).from(expenses).where(inArray(expenses.id, expenseIds)) : [],
  ]);
  const quoteStatus = new Map(qs.map((q) => [q.id, q.status]));
  const expenseDate = new Map(es.map((e) => [e.id, e.date]));

  const items = rows
    .filter((r) => (r.kind === "quote" ? quoteStatus.has(r.entityId) && !(r.status === "pending" && quoteStatus.get(r.entityId) === "accepted") : expenseDate.has(r.entityId)))
    .map((r) => {
      const check = canDecide(r, user.id, others);
      return {
        ...r,
        reasonLabels: reasonLabels(r.reasons),
        href: r.kind === "quote" ? `/pricing/${r.entityId}` : `/expenses?month=${expenseDate.get(r.entityId)!.slice(0, 7)}#expense-${r.entityId}`,
        canDecide: check.ok,
        self: check.ok && check.self,
      };
    });

  return {
    forMe: items.filter((i) => i.status === "pending" && i.canDecide),
    mine: items.filter((i) => i.status === "pending" && i.requestedBy === user.id && !i.canDecide),
    recent: items.filter((i) => i.status !== "pending").slice(0, 10),
    solo: others === 0,
  };
}

export type QuoteApprovalView = {
  state: GateState;
  reasons: string[];
  approval: { id: string; status: string; requestNote: string; decisionNote: string; requesterName: string | null; deciderName: string | null; decidedAt: string | null } | null;
  /** وافق الشريك على سعر سابق ثم تغيّر العرض. */
  stale: boolean;
  canDecide: boolean;
  self: boolean;
  isRequester: boolean;
};

/** حالة الموافقة لعرض واحد، لصفحة العرض. null = لا يحتاج موافقة. */
export async function quoteApprovalView(quote: { id: string; price: number; marginPct: number; status: string }): Promise<QuoteApprovalView | null> {
  const user = await requireUser();
  if (quote.status === "accepted") return null;
  const db = await getDb();
  const { rules, workload } = await getPricingContext();
  const gate = await quoteGate(db, quote, { minMarginPct: rules.minMarginPct, workloadLevel: workload.level });
  if (gate.state === "clear") return null;
  const a = gate.approval;
  const current = a && a.fingerprint === gate.fingerprint ? a : null;
  let names: { requester: string | null; decider: string | null } = { requester: null, decider: null };
  if (current) {
    const ids = [current.requestedBy, current.decidedBy].filter((x): x is string => !!x);
    const rows = ids.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, ids)) : [];
    const byId = new Map(rows.map((r) => [r.id, r.name]));
    names = { requester: current.requestedBy ? (byId.get(current.requestedBy) ?? null) : null, decider: current.decidedBy ? (byId.get(current.decidedBy) ?? null) : null };
  }
  const check = current ? canDecide(current, user.id, await otherUsersCount(user.id)) : null;
  return {
    state: gate.state,
    reasons: reasonLabels(gate.reasons),
    approval: current
      ? {
          id: current.id,
          status: current.status,
          requestNote: current.requestNote,
          decisionNote: current.decisionNote,
          requesterName: names.requester,
          deciderName: names.decider,
          decidedAt: current.decidedAt?.toISOString() ?? null,
        }
      : null,
    stale: !!a && !current && a.status === "approved",
    canDecide: !!check?.ok,
    self: !!(check?.ok && check.self),
    isRequester: current?.requestedBy === user.id,
  };
}

/** شارات الموافقة لمصروفات قائمة: الأحدث لكل مصروف. */
export async function expenseApprovalStates(ids: string[]): Promise<Map<string, { status: string; amount: number }>> {
  await requireUser();
  const db = await getDb();
  const map = await latestApprovals(db, "expense", ids);
  return new Map([...map].map(([id, a]) => [id, { status: a.status, amount: a.amount }]));
}

/** عبء كل شريك في آخر أربعة أسابيع مكتملة. */
export async function currentPartnerLoads() {
  await requireUser();
  const db = await getDb();
  const week = weekStart(todayISO());
  const from = addDays(week, -7 * LOAD_RULES.weeks);
  const [partners, logs] = await Promise.all([
    listPartners(),
    db
      .select({ partnerId: timeLogs.partnerId, date: timeLogs.date, hours: timeLogs.hours })
      .from(timeLogs)
      .where(and(gte(timeLogs.date, from), lt(timeLogs.date, week))),
  ]);
  return partnerLoads(partners, logs, week);
}
