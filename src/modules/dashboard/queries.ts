import { and, count, gte, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { sumOf } from "@/db/helpers";
import { clients as clientsTable, timeLogs } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { addDays, currentMonth, dateShort, days, lastMonths, monthRange, todayISO, weekStart } from "@/lib/format";
import { getSettings, listPartners } from "../core/queries";
import { stageMeta } from "../crm/constants";
import { listClients } from "../crm/queries";
import { listTickets } from "../support/queries";
import { approvalInbox, currentPartnerLoads } from "../governance/queries";
import { currentPhaseGoals } from "../plan/queries";
import {
  cashForecast,
  expensesByCategory,
  getSettlement,
  listExpenses,
  listOperatingCosts,
  listPayments,
  monthlySeries,
  recordedOperatingCostIds,
  revenueByClient,
} from "../finance/queries";
import { assessWorkload } from "../pricing/engine";
import { costModelFrom } from "../pricing/model";
import { listQuotes } from "../pricing/queries";
import { getReview } from "../meetings/queries";
import { listProjects, scheduleOverview } from "../projects/queries";
import { subscriptionSummary } from "../subscriptions/queries";

/** أهداف لوحة المؤشرات الأسبوعية كما في خطة الـ90 يوماً. */
export const WEEKLY_TARGETS = { interviews: 3, newLeads: 5, quotesSent: 2, payingClients90d: 2, conversionPct: 30 };

export type DashboardAlert = { level: "danger" | "warning" | "info"; title: string; detail?: string; href: string };

export async function getDashboard() {
  await requireUser();
  const db = await getDb();
  const today = todayISO();
  const month = currentMonth();
  const months = lastMonths(6);
  const { from: monthFrom, to: monthTo } = monthRange(month);
  const week = weekStart(today);
  const ninetyDaysAgo = addDays(today, -90);

  const [settings, partners, series, categories, projects, clients, quotes, { settlement }, costs, recorded, concentration, recentExpenses, recentPayments, [weekHours], schedules, thisWeekReview, subs, support, approvals, loads, cash, phase, [interviews]] =
    await Promise.all([
      getSettings(),
      listPartners(),
      monthlySeries(months),
      expensesByCategory(monthFrom, monthTo),
      listProjects(),
      listClients(),
      listQuotes(),
      getSettlement(),
      listOperatingCosts(),
      recordedOperatingCostIds(month),
      revenueByClient(ninetyDaysAgo, addDays(today, 1)),
      listExpenses({}, 6),
      listPayments({}, 6),
      db.select({ total: sumOf(timeLogs.hours) }).from(timeLogs).where(gte(timeLogs.date, week)),
      scheduleOverview(),
      getReview(week),
      subscriptionSummary(),
      listTickets(),
      approvalInbox(),
      currentPartnerLoads(),
      cashForecast(),
      currentPhaseGoals(),
      db.select({ n: count() }).from(clientsTable).where(and(isNotNull(clientsTable.interviewedAt), gte(clientsTable.interviewedAt, week))),
    ]);

  const current = series[series.length - 1];
  const previous = series[series.length - 2];
  const annualOperatingCost = costs.filter((c) => c.active).reduce((s, c) => s + c.annual, 0);
  const model = costModelFrom(settings, partners, annualOperatingCost);
  const openProjects = projects.filter((p) => p.open);
  const workload = assessWorkload(
    openProjects.reduce((s, p) => s + p.remainingHours, 0),
    model.weeklyBillableHours,
  );
  const outstanding = projects.reduce((s, p) => s + p.outstanding, 0);
  const weeklyCapacity = partners.reduce((s, p) => s + p.weeklyHours, 0);

  // ── المؤشرات الأسبوعية ──
  const weekStartDate = new Date(`${week}T00:00:00+03:00`);
  const nonDraft = quotes.filter((q) => q.status !== "draft");
  const accepted = quotes.filter((q) => q.status === "accepted").length;
  const kpis = {
    interviews: interviews?.n ?? 0,
    newLeads: clients.filter((c) => c.createdAt >= weekStartDate).length,
    quotesSent: nonDraft.filter((q) => q.createdAt >= weekStartDate).length,
    payingClients90d: concentration.filter((c) => c.key !== "none" && c.value > 0).length,
    conversionPct: nonDraft.length ? (accepted / nonDraft.length) * 100 : null,
    hoursThisWeek: weekHours?.total ?? 0,
    weeklyCapacity,
  };

  // ── التنبيهات ──
  const alerts: DashboardAlert[] = [];
  const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
  const fmt1 = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

  // الأقساط أولاً: المال المتأخر عند العملاء أهم ما يحتاج متابعة.
  const installmentsDue = schedules.flatMap((row) => row.schedule.items.map((item) => ({ ...item, projectId: row.projectId, projectName: row.projectName })));
  const late = installmentsDue.filter((i) => i.status === "overdue").sort((a, b) => b.daysLate - a.daysLate);
  if (late.length) {
    alerts.push({
      level: "danger",
      title:
        late.length === 1
          ? `قسط متأخر ${days(late[0].daysLate)}: ${fmt(late[0].remaining)} ${settings.currency} على «${late[0].projectName}»`
          : `${late.length} أقساط متأخرة بمجموع ${fmt(late.reduce((s, i) => s + i.remaining, 0))} ${settings.currency}`,
      detail: late.length === 1 ? late[0].title : late.slice(0, 3).map((i) => `${i.projectName} (${days(i.daysLate)})`).join("، "),
      href: late.length === 1 ? `/projects/${late[0].projectId}` : "/revenue",
    });
  }
  const weekAgo = Date.now() - 7 * 86_400_000;
  for (const q of quotes.filter((x) => x.acceptedByName && x.acceptedAt && x.acceptedAt.getTime() > weekAgo).slice(0, 3)) {
    alerts.push({
      level: "info",
      title: `قبِل ${q.acceptedByName} عرض «${q.title}» من الرابط`,
      detail: "أُنشئ المشروع وجدول دفعاته. تابع الدفعة المقدمة.",
      href: q.projectId ? `/projects/${q.projectId}` : "/pricing",
    });
  }

  // السيولة: نزول الرصيد المؤكد تحت الصفر خلال الأسابيع القادمة.
  const forecast = cash.forecast;
  if (forecast.firstNegative != null) {
    const w = forecast.weeks[forecast.firstNegative];
    const covered = forecast.weeks.every((x) => x.balanceWithUpside >= 0);
    alerts.push({
      level: covered ? "warning" : "danger",
      title: `الرصيد المتوقع ينزل تحت الصفر ${w.index === 0 ? "هذا الأسبوع" : `أسبوع ${dateShort(w.start)}`}: ${fmt(w.balance)} ${settings.currency}`,
      detail: covered ? "يتغطى إن حُصّلت المتأخرات أو قُبلت العروض المرسلة." : "حتى مع المتأخرات والعروض المرسلة. أجّلوا مصروفاً أو قدّموا موعد دفعة.",
      href: "/cash",
    });
  }

  if (subs.overdue.length) {
    alerts.push({
      level: "warning",
      title: `${subs.overdue.length === 1 ? "اشتراك متأخر" : `${subs.overdue.length} اشتراكات متأخرة`} بمجموع ${fmt(subs.overdueTotal)} ${settings.currency}`,
      detail: subs.overdue
        .slice(0, 3)
        .map((r) => r.clientName ?? r.plan)
        .join("، "),
      href: "/subscriptions",
    });
  }
  const soon = installmentsDue.filter((i) => i.status === "due_soon");
  if (soon.length) {
    alerts.push({
      level: "info",
      title: `${soon.length === 1 ? "قسط يستحق" : `${soon.length} أقساط تستحق`} خلال أسبوع بمجموع ${fmt(soon.reduce((s, i) => s + i.remaining, 0))} ${settings.currency}`,
      detail: soon.slice(0, 3).map((i) => i.projectName).join("، "),
      href: soon.length === 1 ? `/projects/${soon[0].projectId}` : "/revenue",
    });
  }
  const cap = settings.monthlyExpenseCap;
  if (cap > 0 && current.overhead >= cap) {
    alerts.push({ level: "danger", title: `المصروف التشغيلي تجاوز السقف الشهري بـ ${fmt(current.overhead - cap)} ${settings.currency}`, href: "/expenses" });
  } else if (cap > 0 && current.overhead >= cap * 0.8) {
    alerts.push({ level: "warning", title: `المصروف التشغيلي بلغ ${Math.round((current.overhead / cap) * 100)}٪ من السقف الشهري`, href: "/expenses" });
  }

  for (const p of projects) {
    if (p.billing === "one_time" && p.status !== "cancelled" && p.estimatedHours > 0 && p.overrunPct > settings.hoursOverrunAlertPct) {
      alerts.push({
        level: "danger",
        title: `«${p.name}» تجاوز ساعاته المقدّرة بـ ${Math.round(p.overrunPct)}٪`,
        detail: "الخلل في التقدير لا في التنفيذ: ارفعوا هامش المخاطرة في العروض المشابهة.",
        href: `/projects/${p.id}`,
      });
    }
  }

  const revenue90 = concentration.reduce((s, c) => s + c.value, 0);
  const top = concentration[0];
  if (top && top.key !== "none" && revenue90 > 0 && concentration.length > 0) {
    const share = (top.value / revenue90) * 100;
    if (share > settings.clientConcentrationAlertPct) {
      alerts.push({
        level: "warning",
        title: `${Math.round(share)}٪ من إيراد آخر 90 يوماً من عميل واحد (${top.label})`,
        detail: `الحد المتفق عليه ${settings.clientConcentrationAlertPct}٪. كثّفوا قنوات العملاء.`,
        href: "/reports",
      });
    }
  }

  // عبء الشركاء: الاستنزاف تحذير، والسعة المتاحة معلومة تفيد المبيعات.
  for (const l of loads.filter((x) => x.state === "over")) {
    alerts.push({
      level: "warning",
      title: `${l.name}: متوسط ${fmt1(l.avg)} ساعة أسبوعياً في آخر 4 أسابيع، وطاقته المعلنة ${fmt1(l.declared)}`,
      detail: `${l.overWeeks} من 4 أسابيع فوق الحد. وزّعوا البنود أو أجّلوا التزاماً قبل الاستنزاف، أو حدّثوا ساعاته المعلنة إن تغيّرت.`,
      href: "/partners#load",
    });
  }
  const spare = loads.filter((x) => x.state === "under");
  if (spare.length) {
    alerts.push({
      level: "info",
      title: `سعة متاحة: ${spare.map((l) => `${l.name} (${fmt1(l.avg)} من ${fmt1(l.declared)} س أسبوعياً)`).join("، ")}`,
      detail: "وقت يمكن بيعه لمشروع جديد أو توجيهه للتسويق.",
      href: "/partners#load",
    });
  }

  if (workload.level === "full") {
    alerts.push({
      level: "warning",
      title: `الجدول ممتلئ: ${Math.round(workload.backlogWeeks)} أسبوع عمل ملتزم به`,
      detail: "قبول مشروع جديد يتجاوز الطاقة يتطلب موافقة الطرفين.",
      href: "/projects",
    });
  }

  const unsettled = [settlement.treasury, ...settlement.partners].filter((p) => Math.abs(p.balance) >= 1);
  if (unsettled.length) {
    const total = settlement.suggestions.reduce((s, x) => s + x.amount, 0);
    alerts.push({ level: "info", title: `تسوية معلّقة بين الشركاء والخزينة: ${fmt(total)} ${settings.currency}`, href: "/partners" });
  }

  const breached = support.tickets.filter((t) => t.sla.state === "breached");
  if (breached.length) {
    alerts.push({ level: "danger", title: `${breached.length} طلب دعم تجاوز مهلته`, detail: breached.map((t) => `${t.title}${t.clientName ? ` (${t.clientName})` : ""}`).slice(0, 3).join("، "), href: "/support" });
  }
  const atRisk = support.tickets.filter((t) => t.sla.state === "at_risk");
  if (atRisk.length) {
    alerts.push({ level: "warning", title: `${atRisk.length} طلب دعم يقترب من نهاية مهلته`, detail: atRisk.map((t) => t.title).slice(0, 3).join("، "), href: "/support" });
  }

  const followUps = clients.filter((c) => stageMeta(c.stage).open && c.followUpDate && c.followUpDate <= today);
  if (followUps.length) {
    alerts.push({
      level: "info",
      title: `${followUps.length} متابعة عميل حان موعدها`,
      detail: followUps.map((c) => c.name).slice(0, 3).join("، "),
      href: followUps.length === 1 ? `/clients/${followUps[0].id}` : "/clients?view=board",
    });
  }

  const expired = quotes.filter((q) => q.status === "sent" && q.validUntil && q.validUntil < today);
  if (expired.length) {
    alerts.push({ level: "info", title: `${expired.length} عرض مُرسل انتهت صلاحيته دون رد`, href: "/pricing" });
  }

  const pendingCosts = costs.filter((c) => c.active && c.cycle === "monthly" && !recorded.has(c.id));
  if (pendingCosts.length) {
    alerts.push({ level: "info", title: `${pendingCosts.length} بند متكرر لم يُسجَّل هذا الشهر`, href: "/expenses" });
  }

  if (!thisWeekReview) {
    alerts.push({ level: "info", title: "لم يُكتب محضر الاجتماع الأسبوعي لهذا الأسبوع", href: "/meetings" });
  }

  if (annualOperatingCost === 0) {
    alerts.push({ level: "info", title: "أضف التكاليف المتكررة ليصبح التسعير مبنياً على تكلفتكم الفعلية", href: "/expenses/recurring" });
  }

  // ── آخر الحركات ──
  const activity = [
    ...recentExpenses.map((e) => ({ id: `e-${e.id}`, date: e.date, label: e.description, sub: e.categoryName ?? "مصروف", amount: -e.amount })),
    ...recentPayments.map((p) => ({ id: `p-${p.id}`, date: p.date, label: p.projectName ?? "إيراد عام", sub: p.clientName ?? "دفعة مستلمة", amount: p.amount })),
  ]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 7);

  return {
    settings,
    month,
    series,
    current,
    previous,
    categories,
    openProjects,
    outstanding,
    treasury: settlement.treasury,
    model,
    workload,
    kpis,
    alerts,
    approvals,
    loads,
    activity,
    mrr: subs.mrr,
    cash: { end: forecast.endBalance, endWithUpside: forecast.endBalanceWithUpside, lowest: forecast.lowest.balance, lowestWeek: forecast.weeks[forecast.lowest.weekIndex].start, endDate: forecast.end, overdue: forecast.totals.overdue },
    phase,
    isEmpty: !projects.length && !clients.length && !recentExpenses.length && !recentPayments.length,
  };
}
