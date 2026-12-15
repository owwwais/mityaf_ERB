// توقّع السيولة للأسابيع القادمة: منطق خالص مغطّى بالاختبارات.
// السؤال الذي يجيب عنه: «كم سيكون معنا كل أسبوع لو جرت الأمور كما هو مجدول؟»
// المؤكد: أقساط لها موعد، واشتراكات فعّالة، وتكاليف متكررة، ومتوسط المصروف المتغير.
// غير المؤكد يُعرض منفصلاً: متأخرات لم تُحصَّل، وعروض مرسلة مرجّحة باحتمال قبولها.

import { addDays, daysBetween, weekStart } from "../../lib/format";
import { addCycles, type BillingState, type Cycle } from "../subscriptions/billing";

export type FlowKind = "installment" | "subscription" | "cost" | "variable" | "overdue" | "opportunity";

export const FLOW_KINDS: Record<FlowKind, { label: string; certain: boolean }> = {
  installment: { label: "أقساط مستحقة", certain: true },
  subscription: { label: "اشتراكات", certain: true },
  cost: { label: "تكاليف متكررة", certain: true },
  variable: { label: "مصروف متغير متوقع", certain: true },
  overdue: { label: "متأخرات لم تُحصَّل", certain: false },
  opportunity: { label: "عروض مرسلة (مرجّحة)", certain: false },
};

export type FlowItem = {
  kind: FlowKind;
  date: string;
  /** موجب = داخل، سالب = خارج. */
  amount: number;
  label: string;
  href?: string;
  /** تقدير لا موعد معروف له (مخصص شهري أو متوسط). */
  estimated?: boolean;
};

export type CostCycle = "monthly" | "quarterly" | "yearly";
const CYCLE_MONTHS: Record<CostCycle, number> = { monthly: 1, quarterly: 3, yearly: 12 };

export type ForecastInput = {
  today: string;
  weeks: number;
  startingCash: number;
  /** المتبقي من كل قسط لم يُدفع كاملاً، بموعده الفعلي (أو موعد التسليم). */
  installments: { dueDate: string | null; remaining: number; label: string; href?: string }[];
  subscriptions: { amount: number; cycle: Cycle; billing: BillingState; label: string; href?: string }[];
  /** التكاليف المتكررة الفعّالة، مع آخر مرة سُجّلت فيها مصروفاً. */
  costs: { name: string; amount: number; cycle: CostCycle; lastPaid: string | null; href?: string }[];
  /** متوسط المصروف الأسبوعي غير المرتبط ببند متكرر. */
  variableWeekly: number;
  opportunities: { amount: number; probability: number; expectedDate: string; label: string; href?: string }[];
};

export type ForecastWeek = {
  index: number;
  start: string;
  end: string;
  inflow: number;
  outflow: number;
  net: number;
  balance: number;
  /** ما قد يدخل فوق المؤكد: متأخرات وعروض مرجّحة. */
  upside: number;
  balanceWithUpside: number;
  items: FlowItem[];
};

export type Forecast = {
  startingCash: number;
  start: string;
  end: string;
  weeks: ForecastWeek[];
  endBalance: number;
  endBalanceWithUpside: number;
  lowest: { balance: number; weekIndex: number };
  /** أول أسبوع ينزل فيه الرصيد المؤكد تحت الصفر. */
  firstNegative: number | null;
  totals: Record<FlowKind, number>;
  overdue: FlowItem[];
  undated: { count: number; total: number };
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** مواعيد بند متكرر داخل الفترة. ما فات موعده ولم يُسجَّل يُحتسب اليوم مرة واحدة. */
export function costOccurrences(cost: ForecastInput["costs"][number], today: string, end: string): { date: string; amount: number; estimated: boolean }[] {
  const months = CYCLE_MONTHS[cost.cycle];
  const out: { date: string; amount: number; estimated: boolean }[] = [];
  if (cost.lastPaid) {
    let k = 1;
    let next = addCycles(cost.lastPaid, "monthly", months * k);
    if (next < today) {
      out.push({ date: today, amount: cost.amount, estimated: false });
      while (next <= today) next = addCycles(cost.lastPaid, "monthly", months * ++k);
    }
    while (next <= end) {
      out.push({ date: next, amount: cost.amount, estimated: false });
      next = addCycles(cost.lastPaid, "monthly", months * ++k);
    }
    return out;
  }
  // لم يُسجَّل قط: الشهري يُستحق الآن ثم كل شهر، والفصلي والسنوي يُوزَّعان مخصصاً شهرياً
  // لأن موعدهما مجهول، فلا نضعهما كاملين في أسبوع عشوائي.
  const amount = months === 1 ? cost.amount : round2(cost.amount / months);
  for (let k = 0; ; k++) {
    const date = addCycles(today, "monthly", k);
    if (date > end) break;
    out.push({ date, amount, estimated: months !== 1 });
  }
  return out;
}

/** مواعيد فوترة اشتراك داخل الفترة، والمتأخر منه. */
export function subscriptionOccurrences(sub: ForecastInput["subscriptions"][number], today: string, end: string): { overdue: number; dates: { date: string; amount: number }[] } {
  const b = sub.billing;
  if (b.state === "inactive" || !b.nextDue || sub.amount <= 0) return { overdue: 0, dates: [] };
  const dates: { date: string; amount: number }[] = [];
  // المواعيد تتوالى من نهاية الفترة المدفوعة؛ أولها بعد الفترات المتأخرة لم يحن بعد.
  // الرصيد الجزئي يُخصم من أول فترة قادمة إن لم يُستهلك في المتأخر.
  let credit = b.periodsLate > 0 ? 0 : b.credit;
  for (let k = b.periodsLate; ; k++) {
    const date = addCycles(b.paidUntil, sub.cycle, k);
    if (date > end) break;
    if (date < today) continue;
    const amount = round2(Math.max(sub.amount - credit, 0));
    credit = 0;
    if (amount > 0) dates.push({ date, amount });
  }
  return { overdue: b.amountDue, dates };
}

export function forecastCash(input: ForecastInput): Forecast {
  const { today } = input;
  const start = weekStart(today);
  const weeksCount = Math.max(1, Math.floor(input.weeks));
  const end = addDays(start, weeksCount * 7 - 1);
  const items: FlowItem[] = [];
  const overdue: FlowItem[] = [];
  let undatedCount = 0;
  let undatedTotal = 0;

  for (const i of input.installments) {
    if (i.remaining <= 0.005) continue;
    if (!i.dueDate) {
      undatedCount++;
      undatedTotal += i.remaining;
    } else if (i.dueDate < today) {
      overdue.push({ kind: "overdue", date: i.dueDate, amount: i.remaining, label: i.label, href: i.href });
    } else if (i.dueDate <= end) {
      items.push({ kind: "installment", date: i.dueDate, amount: i.remaining, label: i.label, href: i.href });
    }
  }

  for (const s of input.subscriptions) {
    const occ = subscriptionOccurrences(s, today, end);
    if (occ.overdue > 0) overdue.push({ kind: "overdue", date: s.billing.paidUntil, amount: occ.overdue, label: s.label, href: s.href });
    for (const d of occ.dates) items.push({ kind: "subscription", date: d.date, amount: d.amount, label: s.label, href: s.href });
  }

  for (const c of input.costs) {
    if (c.amount <= 0) continue;
    for (const o of costOccurrences(c, today, end)) {
      items.push({ kind: "cost", date: o.date, amount: -o.amount, label: o.estimated ? `${c.name} (مخصص شهري)` : c.name, href: c.href, estimated: o.estimated });
    }
  }

  const upsideItems: FlowItem[] = [];
  for (const o of input.opportunities) {
    const p = Math.min(Math.max(o.probability, 0), 1);
    const amount = round2(o.amount * p);
    if (amount <= 0) continue;
    const date = o.expectedDate < today ? today : o.expectedDate;
    if (date > end) continue;
    upsideItems.push({ kind: "opportunity", date, amount, label: o.label, href: o.href, estimated: true });
  }

  const weeks: ForecastWeek[] = [];
  let balance = round2(input.startingCash);
  let balanceUp = balance;
  let lowest = { balance, weekIndex: 0 };
  let firstNegative: number | null = null;
  const totals: Record<FlowKind, number> = { installment: 0, subscription: 0, cost: 0, variable: 0, overdue: 0, opportunity: 0 };

  for (let w = 0; w < weeksCount; w++) {
    const wStart = addDays(start, w * 7);
    const wEnd = addDays(wStart, 6);
    const inWeek = (d: string) => d >= wStart && d <= wEnd;
    const weekItems = items.filter((x) => inWeek(x.date));
    if (input.variableWeekly > 0) {
      // الأسبوع الجاري: ما مضى منه مصروف فعلاً وداخل في النقد الحالي.
      const share = w === 0 ? (7 - daysBetween(wStart, today)) / 7 : 1;
      const amount = round2(input.variableWeekly * share);
      if (amount > 0) weekItems.push({ kind: "variable", date: w === 0 ? today : wStart, amount: -amount, label: "مصروف متغير (متوسط آخر 90 يوماً)", estimated: true });
    }
    const weekUpside = [...(w === 0 ? overdue : []), ...upsideItems.filter((x) => inWeek(x.date))];

    const inflow = round2(weekItems.filter((x) => x.amount > 0).reduce((s, x) => s + x.amount, 0));
    const outflow = round2(-weekItems.filter((x) => x.amount < 0).reduce((s, x) => s + x.amount, 0));
    const upside = round2(weekUpside.reduce((s, x) => s + x.amount, 0));
    const net = round2(inflow - outflow);
    balance = round2(balance + net);
    balanceUp = round2(balanceUp + net + upside);
    for (const x of [...weekItems, ...weekUpside]) totals[x.kind] = round2(totals[x.kind] + Math.abs(x.amount));
    if (balance < lowest.balance) lowest = { balance, weekIndex: w };
    if (firstNegative == null && balance < 0) firstNegative = w;

    weeks.push({
      index: w,
      start: wStart,
      end: wEnd,
      inflow,
      outflow,
      net,
      balance,
      upside,
      balanceWithUpside: balanceUp,
      items: [...weekItems, ...weekUpside].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.amount - a.amount)),
    });
  }

  return {
    startingCash: round2(input.startingCash),
    start,
    end,
    weeks,
    endBalance: balance,
    endBalanceWithUpside: balanceUp,
    lowest,
    firstNegative,
    totals,
    overdue,
    undated: { count: undatedCount, total: round2(undatedTotal) },
  };
}
