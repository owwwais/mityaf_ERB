// فحص ما قبل الإرسال: ما ينقص العرض قبل أن يراه العميل. لا يمنع الإرسال (موافقة الشريك هي المانع الوحيد)،
// لكنه يذكّر بما يحمي من سوء الفهم: نطاق مكتوب، وما لا يشمله، ومعيار قبول لكل بند.

/** label: الحالة حين تكتمل. todo: ما يُفعل حين تنقص، لرسالة التأكيد. */
export type CheckItem = { key: string; ok: boolean; label: string; todo: string; hint?: string; required: boolean };

export type ChecklistInput = {
  title: string;
  clientId: string | null;
  validUntil: string | null;
  scopeIncluded: string;
  scopeExcluded: string;
  billing: "one_time" | "monthly";
  downPaymentPct: number;
  items: readonly { title: string; hours: number; acceptance?: string }[];
};

export function sendChecklist(d: ChecklistInput, result: { finalPrice: number }, ctx: { today: string; marginOk: boolean }): CheckItem[] {
  const work = d.items.filter((i) => i.title.trim() || i.hours > 0);
  const missingAcceptance = work.filter((i) => !i.acceptance?.trim()).length;
  return [
    { key: "client", ok: !!d.clientId, label: "العميل محدد", todo: "اختر العميل", required: true },
    { key: "price", ok: result.finalPrice > 0 && work.length > 0, label: "بنود العمل وسعرها", todo: "أضف بنود العمل", required: true },
    { key: "included", ok: d.scopeIncluded.trim().length > 0, label: "ما يشمله العرض مكتوب", todo: "اكتب ما يشمله العرض", required: true },
    { key: "excluded", ok: d.scopeExcluded.trim().length > 0, label: "ما لا يشمله مكتوب", todo: "اكتب ما لا يشمله", hint: "يمنع توسّع النطاق دون اتفاق.", required: true },
    {
      key: "acceptance",
      ok: work.length > 0 && missingAcceptance === 0,
      label: "لكل بند معيار قبول",
      todo: "أضف معيار قبول لكل بند",
      hint: missingAcceptance > 0 && work.length > 0 ? `${missingAcceptance} من ${work.length} بلا معيار.` : undefined,
      required: false,
    },
    { key: "valid", ok: !!d.validUntil && d.validUntil >= ctx.today, label: "صلاحية العرض سارية", todo: "حدّث تاريخ الصلاحية", required: true },
    { key: "down", ok: d.billing === "monthly" || d.downPaymentPct > 0, label: "دفعة مقدمة محددة", todo: "حدد دفعة مقدمة", required: false },
    { key: "margin", ok: ctx.marginOk, label: "الهامش فوق الحد أو وافق عليه شريكك", todo: "اطلب موافقة شريكك على الهامش", required: true },
  ];
}

/** ما ينقص من البنود المطلوبة، لرسالة التأكيد. */
export const missingRequired = (items: readonly CheckItem[]) => items.filter((i) => i.required && !i.ok);
