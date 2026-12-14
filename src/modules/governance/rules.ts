// قواعد موافقة الطرفين. منطق صرف بلا قاعدة بيانات، ليُختبر وحده.
//
// ما يحتاج موافقة الشريك الآخر:
// - عرض سعر هامشه تحت الحد الأدنى المتفق عليه، أو يُرسل والجدول ممتلئ: لا يُرسل ولا يُشارك ولا يُقبل قبل الموافقة.
// - مصروف مبلغه عند الحد المحدد أو فوقه: يُسجَّل فوراً (المال صُرف غالباً) ويبقى معلَّماً حتى يراجعه الشريك.
// الموافقة تُعطى على «بصمة» ما رآه الشريك (السعر والهامش، أو المبلغ)؛ تعديله بعدها يُسقطها.

export type ApprovalKind = "quote" | "expense";
export type ApprovalStatus = "pending" | "approved" | "rejected";
export type ApprovalReason = "low_margin" | "over_capacity" | "large_expense";

export const APPROVAL_KINDS: Record<ApprovalKind, string> = { quote: "عرض سعر", expense: "مصروف" };

export const APPROVAL_STATUSES: Record<ApprovalStatus, { label: string; tone: "warning" | "success" | "danger" }> = {
  pending: { label: "بانتظار الموافقة", tone: "warning" },
  approved: { label: "موافق عليه", tone: "success" },
  rejected: { label: "مُعترض عليه", tone: "danger" },
};

export const APPROVAL_REASONS: Record<ApprovalReason, string> = {
  low_margin: "الهامش تحت الحد الأدنى",
  over_capacity: "الجدول ممتلئ",
  large_expense: "مبلغ فوق حد الموافقة",
};

const round = (n: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/** ما رآه الشريك حين وافق. السعر لأقرب هللة والهامش لأقرب عُشر. */
export const quoteFingerprint = (q: { price: number; marginPct: number }) => `${round(q.price, 2)}|${round(q.marginPct, 1)}`;
export const expenseFingerprint = (amount: number) => `${round(amount, 2)}`;

/** لماذا يحتاج العرض موافقة؟ قائمة فارغة = لا يحتاج. */
export function quoteApprovalReasons(q: { price: number; marginPct: number }, minMarginPct: number, workloadLevel: string): ApprovalReason[] {
  const reasons: ApprovalReason[] = [];
  // سماحية صغيرة: عرض هامشه 29.96٪ مع حد 30٪ هو تقريب لا قرار.
  if (q.price > 0 && round(q.marginPct, 1) < minMarginPct - 0.05) reasons.push("low_margin");
  if (workloadLevel === "full") reasons.push("over_capacity");
  return reasons;
}

/** الحد صفر = الميزة متوقفة. */
export const expenseNeedsApproval = (amount: number, threshold: number) => threshold > 0 && amount >= threshold;

export type GateState = "clear" | "required" | ApprovalStatus;

/**
 * حالة البوابة لسجل ما. «clear» لا يحتاج شيئاً، «approved» وافق الشريك على النسخة الحالية،
 * «required» لا طلب قائم للنسخة الحالية (لم يُطلب، أو وُوفق على سعر قديم).
 */
export function gateState(reasons: readonly ApprovalReason[], latest: { status: ApprovalStatus; fingerprint: string } | null, fingerprint: string): GateState {
  if (reasons.length === 0) return "clear";
  if (!latest || latest.fingerprint !== fingerprint) return "required";
  return latest.status;
}

/** هل يمر الإجراء؟ */
export const gatePasses = (state: GateState) => state === "clear" || state === "approved";

export type DecideCheck = { ok: true; self: boolean } | { ok: false; message: string };

/**
 * من يقرر: أي مستخدم غير صاحب الطلب. استثناء واحد: إن لم يوجد في النظام حساب آخر
 * فلصاحب الطلب أن يعتمده بنفسه، ويُسجَّل «اعتماداً ذاتياً» حتى لا يتعطل العمل.
 */
export function canDecide(approval: { status: ApprovalStatus; requestedBy: string | null }, userId: string, otherUsers: number): DecideCheck {
  if (approval.status !== "pending") return { ok: false, message: "حُسم هذا الطلب من قبل." };
  if (approval.requestedBy !== userId) return { ok: true, self: false };
  if (otherUsers === 0) return { ok: true, self: true };
  return { ok: false, message: "الموافقة من شريكك، لا من صاحب الطلب." };
}

/** جملة توضح لماذا توقف الإجراء، تُعرض للمستخدم. */
export function gateMessage(state: GateState, reasons: readonly ApprovalReason[]): string {
  const why = reasons.map((r) => APPROVAL_REASONS[r]).join("، ");
  if (state === "pending") return `بانتظار موافقة شريكك (${why}).`;
  if (state === "rejected") return `اعترض شريكك على هذا العرض (${why}). عدّله أو ناقشه قبل إرساله.`;
  return `يحتاج موافقة شريكك قبل إرساله أو قبوله: ${why}.`;
}
