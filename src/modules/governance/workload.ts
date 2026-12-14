// عبء عمل كل شريك مقارنة بساعاته المعلنة: يكشف الاستنزاف قبل أن يقع، والسعة المتاحة لمشروع جديد.
// منطق صرف بلا قاعدة بيانات.

import { addDays } from "../../lib/format";

export type LoadState = "over" | "under" | "ok" | "idle";

export type PartnerLoad = {
  partnerId: string;
  name: string;
  declared: number;
  /** ساعات كل أسبوع مكتمل، من الأقدم إلى الأحدث. */
  weeks: { start: string; hours: number }[];
  avg: number;
  /** المتوسط ÷ المعلن. */
  ratio: number;
  /** عدد الأسابيع التي تجاوزت حد الإرهاق. */
  overWeeks: number;
  state: LoadState;
};

export const LOAD_RULES = { weeks: 4, over: 1.2, under: 0.5 };

/**
 * يحسب العبء على الأسابيع المكتملة فقط (قبل الأسبوع الجاري)، حتى لا يظهر الشريك «خاملاً» صباح الأحد.
 * شريك لم يسجل ساعة واحدة في النافذة يُعدّ «idle»: لا بيانات، لا حكم.
 */
export function partnerLoads(
  partners: readonly { id: string; name: string; weeklyHours: number }[],
  logs: readonly { partnerId: string; date: string; hours: number }[],
  currentWeekStart: string,
  rules = LOAD_RULES,
): PartnerLoad[] {
  const starts = Array.from({ length: rules.weeks }, (_, i) => addDays(currentWeekStart, -7 * (rules.weeks - i)));
  const from = starts[0];
  return partners
    .filter((p) => p.weeklyHours > 0)
    .map((p) => {
      const weeks = starts.map((start) => {
        const end = addDays(start, 7);
        const hours = logs.filter((l) => l.partnerId === p.id && l.date >= start && l.date < end).reduce((s, l) => s + l.hours, 0);
        return { start, hours: Math.round(hours * 10) / 10 };
      });
      const total = logs.filter((l) => l.partnerId === p.id && l.date >= from && l.date < currentWeekStart).reduce((s, l) => s + l.hours, 0);
      const avg = Math.round((total / rules.weeks) * 10) / 10;
      const ratio = avg / p.weeklyHours;
      const overWeeks = weeks.filter((w) => w.hours > p.weeklyHours * rules.over).length;
      const state: LoadState = total === 0 ? "idle" : ratio > rules.over ? "over" : ratio < rules.under ? "under" : "ok";
      return { partnerId: p.id, name: p.name, declared: p.weeklyHours, weeks, avg, ratio, overWeeks, state };
    });
}

export const LOAD_STATES: Record<LoadState, { label: string; tone: "danger" | "warning" | "success" | "neutral" | "info" }> = {
  over: { label: "فوق طاقته", tone: "warning" },
  under: { label: "سعة متاحة", tone: "info" },
  ok: { label: "متوازن", tone: "success" },
  idle: { label: "لا ساعات مسجلة", tone: "neutral" },
};
