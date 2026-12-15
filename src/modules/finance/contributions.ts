// مساهمات المؤسسين: مرجع رقمي لحسم النسب، كما ينص اتفاق المؤسسين:
// «تُبنى النسبة على الأصول التي يدخل بها كل طرف، والوقت المتعهّد به، والمال المدفوع».
// منطق خالص بلا قاعدة بيانات.

export type ContributionKind = "cash" | "asset" | "other";

export type ContributionEntry = { partnerId: string; kind: ContributionKind; value: number };

export type PartnerContribution = {
  id: string;
  name: string;
  hourlyCost: number;
  timeHours: number;
  /** الساعات المسجّلة × السعر الحقيقي لساعة الشريك. */
  timeValue: number;
  cash: number;
  assets: number;
  other: number;
  total: number;
  sharePct: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function computeContributions(input: {
  partners: { id: string; name: string; hourlyCost: number }[];
  hours: Map<string, number>;
  entries: ContributionEntry[];
}): { partners: PartnerContribution[]; total: number } {
  const rows = input.partners.map((p) => {
    const timeHours = input.hours.get(p.id) ?? 0;
    const mine = input.entries.filter((e) => e.partnerId === p.id);
    const sum = (kind: ContributionKind) => mine.filter((e) => e.kind === kind).reduce((s, e) => s + e.value, 0);
    const timeValue = timeHours * p.hourlyCost;
    const cash = sum("cash");
    const assets = sum("asset");
    const other = sum("other");
    return { id: p.id, name: p.name, hourlyCost: p.hourlyCost, timeHours, timeValue, cash, assets, other, total: timeValue + cash + assets + other };
  });
  const total = rows.reduce((s, r) => s + r.total, 0);
  return {
    total: round2(total),
    partners: rows.map((r) => ({
      ...r,
      timeValue: round2(r.timeValue),
      total: round2(r.total),
      sharePct: total > 0 ? (r.total / total) * 100 : 0,
    })),
  };
}

/** متوسط الساعات الأسبوعية الفعلية مقابل المعلنة (القيد الحاكم: 10–20 ساعة بجانب الوظيفة). */
export function commitment(loggedHours: number, weeks: number, declared: number): { weeklyAverage: number; declared: number; pct: number } {
  const weeklyAverage = weeks > 0 ? loggedHours / weeks : 0;
  return { weeklyAverage: round2(weeklyAverage), declared, pct: declared > 0 ? round2((weeklyAverage / declared) * 100) : 0 };
}
