// فوترة الاشتراكات: منطق خالص مغطّى بالاختبارات.
// ما دُفع يُقاس بالفترات: مجموع الدفعات المرتبطة ÷ سعر الدورة. فحذف دفعة أو تعديلها
// يعيد الحساب تلقائياً، والدفعة الجزئية تبقى رصيداً للفترة التالية.

export type Cycle = "monthly" | "yearly";
export type SubscriptionStatus = "trial" | "active" | "paused" | "cancelled";

export type BillingInput = { amount: number; cycle: Cycle; status: SubscriptionStatus; startDate: string };

export type BillingState = {
  periodsPaid: number;
  credit: number;
  /** نهاية الفترة المدفوعة = موعد الاستحقاق التالي. */
  paidUntil: string;
  nextDue: string | null;
  periodsLate: number;
  amountDue: number;
  state: "ok" | "due_soon" | "overdue" | "trial" | "inactive";
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const DUE_SOON_DAYS = 7;

export function addCycles(iso: string, cycle: Cycle, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const months = (cycle === "monthly" ? 1 : 12) * n;
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export function billingState(sub: BillingInput, paidTotal: number, today: string): BillingState {
  const periodsPaid = sub.amount > 0 ? Math.floor((paidTotal + 0.005) / sub.amount) : 0;
  const credit = round2(Math.max(paidTotal - periodsPaid * sub.amount, 0));
  const paidUntil = addCycles(sub.startDate, sub.cycle, periodsPaid);
  const base = { periodsPaid, credit, paidUntil };

  if (sub.status === "paused" || sub.status === "cancelled") {
    return { ...base, nextDue: null, periodsLate: 0, amountDue: 0, state: "inactive" };
  }
  if (sub.status === "trial" && sub.startDate > today) {
    return { ...base, nextDue: sub.startDate, periodsLate: 0, amountDue: 0, state: "trial" };
  }

  let periodsLate = 0;
  while (addCycles(paidUntil, sub.cycle, periodsLate) < today && periodsLate < 1200) periodsLate++;
  const amountDue = round2(Math.max(periodsLate * sub.amount - credit, 0));
  const state = periodsLate > 0 ? "overdue" : daysBetween(today, paidUntil) <= DUE_SOON_DAYS ? "due_soon" : "ok";
  return { ...base, nextDue: paidUntil, periodsLate, amountDue, state };
}

/** الإيراد الشهري المتكرر من الاشتراكات الفعّالة فقط؛ السنوي يُحسب بجزء من اثني عشر. */
export function recurringRevenue(subs: BillingInput[]): { mrr: number; arr: number } {
  const mrr = subs.filter((s) => s.status === "active").reduce((s, x) => s + (x.cycle === "yearly" ? x.amount / 12 : x.amount), 0);
  return { mrr: round2(mrr), arr: round2(mrr * 12) };
}
