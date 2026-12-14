// جدول دفعات المشروع: منطق خالص بلا قاعدة بيانات، مغطّى بالاختبارات.

export type InstallmentStatus = "paid" | "partial" | "overdue" | "due_soon" | "upcoming" | "undated";

export type InstallmentInput = { id: string; title: string; amount: number; dueDate: string | null; sort: number };
export type InstallmentPayment = { amount: number; installmentId: string | null };

export type InstallmentState<T extends InstallmentInput = InstallmentInput> = T & {
  paid: number;
  remaining: number;
  status: InstallmentStatus;
  /** تاريخ القسط، أو موعد تسليم المشروع إن كان القسط «عند التسليم». */
  effectiveDue: string | null;
  daysLate: number;
};

export type ScheduleStatus<T extends InstallmentInput = InstallmentInput> = {
  items: InstallmentState<T>[];
  total: number;
  paid: number;
  remaining: number;
  overdue: number;
  /** أول قسط لم يُدفع كاملاً. */
  next: InstallmentState<T> | null;
  /** مجموع الأقساط ناقص سعر المشروع (صفر = متطابق). */
  mismatch: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;
const DUE_SOON_DAYS = 7;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** الجدول الافتراضي: دفعة مقدمة عند التعاقد والباقي عند التسليم، كما يعد الموقع. */
export function defaultSchedule(opts: { price: number; downPaymentPct: number; startDate: string }): { title: string; amount: number; dueDate: string | null }[] {
  const price = round2(Math.max(opts.price, 0));
  if (price <= 0) return [];
  const pct = Math.min(Math.max(opts.downPaymentPct, 0), 100);
  if (pct >= 100) return [{ title: "كامل المبلغ عند التعاقد", amount: price, dueDate: opts.startDate }];
  if (pct <= 0) return [{ title: "كامل المبلغ عند التسليم", amount: price, dueDate: null }];
  const first = Math.round((price * pct) / 100);
  return [
    { title: "دفعة مقدمة عند التعاقد", amount: first, dueDate: opts.startDate },
    { title: "الدفعة النهائية عند التسليم", amount: round2(price - first), dueDate: null },
  ];
}

/**
 * حالة كل قسط. الدفعة المرتبطة بقسط تُحسب له، وما زاد عنه أو لم يُربط بقسط
 * يملأ الأقساط الأقدم استحقاقاً أولاً.
 */
export function scheduleStatus<T extends InstallmentInput>(
  installments: T[],
  payments: InstallmentPayment[],
  opts: { today: string; projectDueDate: string | null; price?: number },
): ScheduleStatus<T> {
  const due = (i: T) => i.dueDate ?? opts.projectDueDate;
  const ordered = [...installments].sort((a, b) => {
    const da = due(a);
    const db = due(b);
    if (da !== db) return da == null ? 1 : db == null ? -1 : da < db ? -1 : 1;
    return a.sort - b.sort;
  });

  const ids = new Set(installments.map((i) => i.id));
  const linked = new Map<string, number>();
  let pool = 0;
  for (const p of payments) {
    if (p.installmentId && ids.has(p.installmentId)) linked.set(p.installmentId, (linked.get(p.installmentId) ?? 0) + p.amount);
    else pool += p.amount;
  }

  const paidById = new Map<string, number>();
  for (const i of ordered) {
    const own = linked.get(i.id) ?? 0;
    paidById.set(i.id, Math.min(own, i.amount));
    pool += Math.max(own - i.amount, 0);
  }
  for (const i of ordered) {
    const gap = i.amount - (paidById.get(i.id) ?? 0);
    const take = Math.min(gap, pool);
    if (take > 0) {
      paidById.set(i.id, (paidById.get(i.id) ?? 0) + take);
      pool -= take;
    }
  }

  const items: InstallmentState<T>[] = ordered.map((i) => {
    const paid = round2(paidById.get(i.id) ?? 0);
    const remaining = round2(Math.max(i.amount - paid, 0));
    const effectiveDue = due(i);
    const daysLate = effectiveDue && remaining > 0 ? Math.max(daysBetween(effectiveDue, opts.today), 0) : 0;
    let status: InstallmentStatus;
    if (remaining <= 0.005) status = "paid";
    else if (effectiveDue && effectiveDue < opts.today) status = "overdue";
    else if (paid > 0) status = "partial";
    else if (!effectiveDue) status = "undated";
    else if (daysBetween(opts.today, effectiveDue) <= DUE_SOON_DAYS) status = "due_soon";
    else status = "upcoming";
    return { ...i, paid, remaining, status, effectiveDue, daysLate };
  });

  const total = round2(installments.reduce((s, i) => s + i.amount, 0));
  const paid = round2(items.reduce((s, i) => s + i.paid, 0));
  return {
    items,
    total,
    paid,
    remaining: round2(total - paid),
    overdue: round2(items.filter((i) => i.status === "overdue").reduce((s, i) => s + i.remaining, 0)),
    next: items.find((i) => i.remaining > 0) ?? null,
    mismatch: opts.price == null ? 0 : round2(total - opts.price),
  };
}
