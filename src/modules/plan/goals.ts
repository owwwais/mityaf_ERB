// أهداف المراحل من «خطة التوسع والنمو» في Notion: منطق خالص مغطّى بالاختبارات.

export const PHASES = {
  1: { title: "التأسيس والمسار الطارئ", period: "الشهر 1–3" },
  2: { title: "الاستقرار وإطلاق المنتجات", period: "الشهر 4–6" },
  3: { title: "التوسع وبناء الفريق", period: "الشهر 6–12" },
} as const;
export type Phase = keyof typeof PHASES;
export const PHASE_KEYS = [1, 2, 3] as const;

export const AUTO_METRICS = {
  revenue_30d: { label: "إيراد آخر 30 يوماً", unit: "money" },
  mrr: { label: "الإيراد الشهري المتكرر", unit: "money" },
  cash: { label: "النقد المتاح", unit: "money" },
  paying_clients: { label: "عملاء دفعوا", unit: "count" },
  delivered_projects: { label: "مشاريع مسلّمة", unit: "count" },
  active_subscriptions: { label: "اشتراكات فعّالة", unit: "count" },
} as const;
export type AutoMetric = keyof typeof AUTO_METRICS;

export const GOAL_METRICS = {
  ...AUTO_METRICS,
  manual: { label: "رقم أحدّثه بنفسي", unit: "count" },
  milestone: { label: "إنجاز: تم أو لم يتم", unit: null },
} as const;
export type GoalMetric = keyof typeof GOAL_METRICS;
export const GOAL_METRIC_KEYS = Object.keys(GOAL_METRICS) as [GoalMetric, ...GoalMetric[]];

export const isAutoMetric = (m: string): m is AutoMetric => m in AUTO_METRICS;

export type GoalInput = { phase: number; metric: string; target: number | null; current: number; done: boolean };

export type GoalProgress = {
  value: number;
  target: number;
  /** 0..1 */
  ratio: number;
  achieved: boolean;
  unit: "money" | "count" | null;
  auto: boolean;
};

export function goalProgress(goal: GoalInput, metrics: Record<AutoMetric, number>): GoalProgress {
  if (goal.metric === "milestone") {
    return { value: goal.done ? 1 : 0, target: 1, ratio: goal.done ? 1 : 0, achieved: goal.done, unit: null, auto: false };
  }
  const auto = isAutoMetric(goal.metric);
  const value = auto ? metrics[goal.metric as AutoMetric] : goal.current;
  const target = goal.target ?? 0;
  const unit = auto ? AUTO_METRICS[goal.metric as AutoMetric].unit : "count";
  const ratio = target > 0 ? Math.min(Math.max(value / target, 0), 1) : 0;
  return { value, target, ratio, achieved: target > 0 && value >= target, unit, auto };
}

/** المرحلة الحالية: أول مرحلة فيها هدف لم يتحقق. إن تحقق كل شيء فهي آخر مرحلة لها أهداف. */
export function currentPhase(goals: { phase: number; achieved: boolean }[]): Phase {
  const open = goals.filter((g) => !g.achieved).map((g) => g.phase);
  const pick = open.length ? Math.min(...open) : goals.length ? Math.max(...goals.map((g) => g.phase)) : 1;
  return (PHASE_KEYS as readonly number[]).includes(pick) ? (pick as Phase) : 1;
}

/** أهداف الخطة كما كُتبت في Notion: نقطة بداية تعدّلانها. */
export const PLAN_GOALS: { phase: Phase; title: string; metric: GoalMetric; target: number | null }[] = [
  { phase: 1, title: "إيراد 5,000 ريال شهرياً", metric: "revenue_30d", target: 5000 },
  { phase: 1, title: "أول عقدين مدفوعين", metric: "paying_clients", target: 2 },
  { phase: 1, title: "وسيلة فوترة نظامية (وثيقة عمل حر أو سجل)", metric: "milestone", target: null },
  { phase: 2, title: "5 منتجات رقمية معروفة وتعمل", metric: "manual", target: 5 },
  { phase: 2, title: "الحصول على سجل تجاري", metric: "milestone", target: null },
  { phase: 3, title: "إطلاق الشركة وعقود مع الشركات", metric: "milestone", target: null },
];
