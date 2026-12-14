import { and, asc, count, eq, gte, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { sumOf } from "@/db/helpers";
import { clients, goals, hypothesisNotes, payments, projects, quotes, subscriptions, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { addDays, todayISO, weekStart } from "@/lib/format";
import { getSettings, listPartners } from "../core/queries";
import { getAnnualOperatingCost, getSettlement } from "../finance/queries";
import { costModelFrom } from "../pricing/model";
import { hoursByPartner, listProjects } from "../projects/queries";
import { recurringRevenue } from "../subscriptions/billing";
import { currentPhase, goalProgress, PHASES, type AutoMetric, type Phase } from "./goals";
import { evaluateHypotheses, HYPOTHESES, quoteOutcome, type HypothesisData } from "./hypotheses";

const DELIVERED = ["delivered", "closed"];

/** قيم المقاييس التلقائية للأهداف. */
export async function goalMetrics(): Promise<Record<AutoMetric, number>> {
  await requireUser();
  const db = await getDb();
  const today = todayISO();
  const [[revenue], [paying], [delivered], subs, { settlement }] = await Promise.all([
    db
      .select({ total: sumOf(payments.amount) })
      .from(payments)
      .where(gte(payments.date, addDays(today, -29))),
    // العميل الدافع: من الدفعة نفسها أو من مشروعها.
    db
      .select({ n: sql<number>`count(distinct coalesce(${payments.clientId}, ${projects.clientId}))`.mapWith(Number) })
      .from(payments)
      .leftJoin(projects, eq(payments.projectId, projects.id)),
    db.select({ n: count() }).from(projects).where(inArray(projects.status, DELIVERED)),
    db.select({ amount: subscriptions.amount, cycle: subscriptions.cycle, status: subscriptions.status, startDate: subscriptions.startDate }).from(subscriptions),
    getSettlement(),
  ]);
  return {
    revenue_30d: revenue?.total ?? 0,
    mrr: recurringRevenue(subs).mrr,
    cash: settlement.totals.cash,
    paying_clients: paying?.n ?? 0,
    delivered_projects: delivered?.n ?? 0,
    active_subscriptions: subs.filter((s) => s.status === "active").length,
  };
}

/** بيانات الفرضيات من المقابلات والعروض والمشاريع المسلّمة. */
async function hypothesisData(): Promise<HypothesisData> {
  const db = await getDb();
  const today = todayISO();
  const [interviewRows, invoiceRows, quoteRows, projectRows, settings, partners, annualCost] = await Promise.all([
    db.select({ pain: clients.painConfirmed }).from(clients).where(isNotNull(clients.interviewedAt)),
    db.select({ yes: clients.needsTaxInvoice }).from(clients).where(isNotNull(clients.needsTaxInvoice)),
    db
      .select({ id: quotes.id, status: quotes.status, validUntil: quotes.validUntil, price: quotes.price, inputs: quotes.inputs, serviceId: quotes.serviceId })
      .from(quotes)
      .where(ne(quotes.status, "draft")),
    listProjects(),
    getSettings(),
    listPartners({ includeInactive: true }),
    getAnnualOperatingCost(),
  ]);

  const quoteById = new Map(quoteRows.map((q) => [q.id, q]));
  const projectByQuote = new Map(projectRows.filter((p) => p.quoteId).map((p) => [p.quoteId!, p]));
  const delivered = projectRows.filter((p) => DELIVERED.includes(p.status) && p.billing === "one_time");

  // تكلفة الساعة المحمّلة لكل شريك كما يحسبها محرك التسعير، حتى يُقارن الهامش الفعلي بالمسعَّر.
  const model = costModelFrom(settings, partners, annualCost);
  const loaded = new Map(model.partners.map((p) => [p.id, p.loadedPerHour]));
  const fallbackRate = model.blendedLaborPerHour + model.overheadPerHour;
  const logged = await hoursByPartner(delivered.map((p) => p.id));
  const labor = new Map<string, number>();
  for (const r of logged) labor.set(r.projectId, (labor.get(r.projectId) ?? 0) + r.hours * (loaded.get(r.partnerId) ?? fallbackRate));

  return {
    interviews: interviewRows.map((r) => r.pain),
    invoiceAnswers: invoiceRows.map((r) => r.yes === true),
    quotes: quoteRows.map((q) => {
      const project = projectByQuote.get(q.id);
      const downPct = Math.min(Math.max(q.inputs?.downPaymentPct ?? 0, 0), 100);
      const downAmount = (q.price * downPct) / 100;
      return {
        outcome: quoteOutcome(q.status, q.validUntil, today),
        downPaid: !!project && project.collected > 0 && project.collected + 0.005 >= downAmount,
      };
    }),
    delivered: delivered.map((p) => ({
      serviceId: (p.quoteId && quoteById.get(p.quoteId)?.serviceId) || null,
      basedOnProduct: p.basedOnProduct,
      estimatedHours: p.estimatedHours,
      hours: p.hoursLogged,
      onTime: p.dueDate && p.deliveredAt ? p.deliveredAt <= p.dueDate : null,
      price: p.price,
      cost: (labor.get(p.id) ?? 0) + p.directCost,
    })),
  };
}

export async function planOverview() {
  await requireUser();
  const db = await getDb();
  const week = weekStart(todayISO());
  const [goalRows, metrics, data, notes, [interviewsThisWeek], clientRows] = await Promise.all([
    db.select().from(goals).orderBy(asc(goals.phase), asc(goals.sort), asc(goals.createdAt)),
    goalMetrics(),
    hypothesisData(),
    db.select({ key: hypothesisNotes.key, decision: hypothesisNotes.decision, updatedAt: hypothesisNotes.updatedAt, by: users.name }).from(hypothesisNotes).leftJoin(users, eq(hypothesisNotes.updatedBy, users.id)),
    db.select({ n: count() }).from(clients).where(and(isNotNull(clients.interviewedAt), gte(clients.interviewedAt, week))),
    db.select({ id: clients.id, name: clients.name, interviewedAt: clients.interviewedAt }).from(clients).orderBy(asc(clients.name)),
  ]);

  const withProgress = goalRows.map((g) => ({ ...g, progress: goalProgress(g, metrics) }));
  const phase = currentPhase(withProgress.map((g) => ({ phase: g.phase, achieved: g.progress.achieved })));
  const phases = (Object.keys(PHASES).map(Number) as Phase[]).map((p) => {
    const list = withProgress.filter((g) => g.phase === p);
    return { phase: p, ...PHASES[p], goals: list, achieved: list.filter((g) => g.progress.achieved).length, current: p === phase };
  });

  const noteBy = new Map(notes.map((n) => [n.key, n]));
  const results = evaluateHypotheses(data);
  const hypotheses = HYPOTHESES.map((def) => ({ ...def, ...results.find((r) => r.key === def.key)!, note: results.find((r) => r.key === def.key)!.note, decision: noteBy.get(def.key) ?? null }));

  return {
    phases,
    phase,
    metrics,
    hasGoals: goalRows.length > 0,
    hypotheses,
    interviews: { total: data.interviews.length, thisWeek: interviewsThisWeek?.n ?? 0 },
    clients: clientRows,
  };
}

/** أهداف المرحلة الحالية بإيجاز: للوحة القيادة والاجتماع الأسبوعي. */
export async function currentPhaseGoals() {
  await requireUser();
  const db = await getDb();
  const [goalRows, metrics] = await Promise.all([db.select().from(goals).orderBy(asc(goals.phase), asc(goals.sort), asc(goals.createdAt)), goalMetrics()]);
  const withProgress = goalRows.map((g) => ({ ...g, progress: goalProgress(g, metrics) }));
  const phase = currentPhase(withProgress.map((g) => ({ phase: g.phase, achieved: g.progress.achieved })));
  return { phase, ...PHASES[phase], goals: withProgress.filter((g) => g.phase === phase) };
}
