// دقة التقدير: كم تجاوزت المشاريع المنتهية ساعاتها المقدّرة، لكل خدمة.
// منها يُقترح هامش المخاطرة للعرض التالي من الخدمة نفسها، بدل التخمين.

export type AccuracyRow = {
  serviceId: string | null;
  status: string;
  billing: string;
  /** الساعات المقدّرة في العرض قبل هامش المخاطرة. */
  estimatedHours: number;
  actualHours: number;
};

export type ServiceAccuracy = {
  projects: number;
  /** متوسط التجاوز (سالب = انتهت أسرع من التقدير). */
  avgOverrunPct: number;
  worstOverrunPct: number;
  /** هامش المخاطرة المقترح، مقرّب لأقرب 5. */
  suggestedRiskPct: number;
  /** مشروعان على الأقل: ما دون ذلك قصة لا نمط. */
  reliable: boolean;
};

const FINISHED = new Set(["delivered", "closed"]);
export const ALL_SERVICES = "*";

const roundTo5 = (n: number) => Math.round(n / 5) * 5;

function summarize(overruns: number[]): ServiceAccuracy {
  const avg = overruns.reduce((s, x) => s + x, 0) / overruns.length;
  return {
    projects: overruns.length,
    avgOverrunPct: Math.round(avg),
    worstOverrunPct: Math.round(Math.max(...overruns)),
    suggestedRiskPct: Math.min(Math.max(roundTo5(avg), 0), 100),
    reliable: overruns.length >= 2,
  };
}

/**
 * مشاريع مقطوعة منتهية فقط: الباقات الشهرية تتراكم ساعاتها كل شهر فلا تقارن بتقدير شهر واحد،
 * والمشاريع الجارية لم تنتهِ ساعاتها بعد. المفتاح ALL_SERVICES يجمع كل المشاريع.
 */
export function estimationAccuracy(rows: readonly AccuracyRow[]): Map<string, ServiceAccuracy> {
  const groups = new Map<string, number[]>();
  for (const r of rows) {
    if (!FINISHED.has(r.status) || r.billing !== "one_time" || r.estimatedHours <= 0) continue;
    const overrun = (r.actualHours / r.estimatedHours - 1) * 100;
    for (const key of r.serviceId ? [r.serviceId, ALL_SERVICES] : [ALL_SERVICES]) {
      groups.set(key, [...(groups.get(key) ?? []), overrun]);
    }
  }
  return new Map([...groups].map(([k, v]) => [k, summarize(v)]));
}
