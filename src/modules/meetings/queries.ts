import { and, desc, eq, gte, lt, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { sumOf } from "@/db/helpers";
import { clients, expenses, payments, quotes, timeLogs, weeklyReviews } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { addDays } from "@/lib/format";

/** بداية اليوم بتوقيت الرياض، لمقارنة أعمدة الطوابع الزمنية بتواريخ الأسبوع. */
const riyadhMidnight = (iso: string) => new Date(`${iso}T00:00:00+03:00`);

export type WeekMetrics = {
  revenue: number;
  expenses: number;
  net: number;
  newLeads: number;
  quotesSent: number;
  interviews: number;
  hoursByPartner: Map<string, number>;
  hours: number;
};

export async function weekMetrics(weekStart: string): Promise<WeekMetrics> {
  await requireUser();
  const db = await getDb();
  const from = weekStart;
  const to = addDays(weekStart, 7);
  const [[rev], [exp], leads, sent, logged, interviews] = await Promise.all([
    db.select({ total: sumOf(payments.amount) }).from(payments).where(and(gte(payments.date, from), lt(payments.date, to))),
    db.select({ total: sumOf(expenses.amount) }).from(expenses).where(and(gte(expenses.date, from), lt(expenses.date, to))),
    db
      .select({ id: clients.id })
      .from(clients)
      .where(and(gte(clients.createdAt, riyadhMidnight(from)), lt(clients.createdAt, riyadhMidnight(to)))),
    db
      .select({ id: quotes.id })
      .from(quotes)
      .where(and(ne(quotes.status, "draft"), gte(quotes.createdAt, riyadhMidnight(from)), lt(quotes.createdAt, riyadhMidnight(to)))),
    db
      .select({ partnerId: timeLogs.partnerId, hours: sumOf(timeLogs.hours) })
      .from(timeLogs)
      .where(and(gte(timeLogs.date, from), lt(timeLogs.date, to)))
      .groupBy(timeLogs.partnerId),
    db
      .select({ id: clients.id })
      .from(clients)
      .where(and(gte(clients.interviewedAt, from), lt(clients.interviewedAt, to))),
  ]);
  const hoursByPartner = new Map(logged.map((r) => [r.partnerId, r.hours]));
  return {
    revenue: rev?.total ?? 0,
    expenses: exp?.total ?? 0,
    net: (rev?.total ?? 0) - (exp?.total ?? 0),
    newLeads: leads.length,
    quotesSent: sent.length,
    interviews: interviews.length,
    hoursByPartner,
    hours: logged.reduce((s, r) => s + r.hours, 0),
  };
}

export async function getReview(weekStart: string) {
  await requireUser();
  const db = await getDb();
  const [row] = await db.select().from(weeklyReviews).where(eq(weeklyReviews.weekStart, weekStart)).limit(1);
  return row ?? null;
}

/** المحاضر السابقة (للأحدث أولاً): سجل القرارات. */
export async function listReviews(limit = 26) {
  await requireUser();
  const db = await getDb();
  return db.select().from(weeklyReviews).orderBy(desc(weeklyReviews.weekStart)).limit(limit);
}
