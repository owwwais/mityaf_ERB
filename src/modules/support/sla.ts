// مهلة طلبات الدعم (SLA): متى يجب حل الطلب، وكم بقي، وهل تأخر.
// منطق خالص بلا قاعدة بيانات، مختبر في sla.test.ts.

import type { Tone } from "../../components/ui";

export const PRIORITIES = {
  urgent: { label: "عاجل", tone: "danger" as Tone },
  high: { label: "مرتفع", tone: "warning" as Tone },
  normal: { label: "عادي", tone: "info" as Tone },
  low: { label: "منخفض", tone: "neutral" as Tone },
} as const;
export type Priority = keyof typeof PRIORITIES;
export const PRIORITY_KEYS = Object.keys(PRIORITIES) as [Priority, ...Priority[]];

export const TICKET_STATUSES = {
  open: { label: "جديد", tone: "info" as Tone, open: true },
  in_progress: { label: "قيد العمل", tone: "primary" as Tone, open: true },
  waiting: { label: "بانتظار العميل", tone: "neutral" as Tone, open: true },
  resolved: { label: "محلول", tone: "success" as Tone, open: false },
} as const;
export type TicketStatus = keyof typeof TICKET_STATUSES;
export const TICKET_STATUS_KEYS = Object.keys(TICKET_STATUSES) as [TicketStatus, ...TicketStatus[]];

export const CHANNELS = { whatsapp: "واتساب", email: "بريد", phone: "اتصال", meeting: "اجتماع", other: "أخرى" } as const;
export type Channel = keyof typeof CHANNELS;
export const CHANNEL_KEYS = Object.keys(CHANNELS) as [Channel, ...Channel[]];

/** ساعات الحل الافتراضية لكل أولوية. */
export const DEFAULT_SLA_HOURS: Record<Priority, number> = { urgent: 4, high: 24, normal: 72, low: 168 };

const HOUR = 3_600_000;
const MINUTE = 60_000;
/** «في خطر» حين يبقى أقل من ربع المهلة. */
const AT_RISK_SHARE = 0.25;

export type SlaClock = {
  priority: string;
  status: string;
  openedAt: Date;
  firstResponseAt: Date | null;
  resolvedAt: Date | null;
  waitingSince: Date | null;
  waitedMinutes: number;
};

export type SlaState = "on_track" | "at_risk" | "breached" | "paused" | "met" | "missed";

export type Sla = {
  state: SlaState;
  dueAt: Date;
  /** الموجب: الوقت الباقي. السالب: مقدار التأخر. للمحلول: هامشه عند الحل. */
  remainingMs: number;
  /** نسبة ما استُهلك من المهلة (0–100+). */
  usedPct: number;
};

export function slaHoursFor(priority: string, hours: Partial<Record<string, number>> | null | undefined): number {
  const p = (priority in DEFAULT_SLA_HOURS ? priority : "normal") as Priority;
  const h = Number(hours?.[p]);
  return Number.isFinite(h) && h > 0 ? h : DEFAULT_SLA_HOURS[p];
}

/** مجموع وقت الانتظار بالمللي ثانية حتى لحظة معيّنة، بما فيه الانتظار الجاري. */
function waitedMs(t: SlaClock, at: Date): number {
  const current = t.waitingSince ? Math.max(at.getTime() - t.waitingSince.getTime(), 0) : 0;
  return t.waitedMinutes * MINUTE + current;
}

export function computeSla(t: SlaClock, hours: Partial<Record<string, number>> | null | undefined, now: Date): Sla {
  const windowMs = slaHoursFor(t.priority, hours) * HOUR;
  const end = t.resolvedAt ?? now;
  const dueAt = new Date(t.openedAt.getTime() + windowMs + waitedMs(t, end));
  const remainingMs = dueAt.getTime() - end.getTime();
  const usedPct = Math.max(((windowMs - remainingMs) / windowMs) * 100, 0);
  let state: SlaState;
  if (t.resolvedAt) state = remainingMs >= 0 ? "met" : "missed";
  else if (t.status === "waiting") state = "paused";
  else if (remainingMs < 0) state = "breached";
  else if (remainingMs < windowMs * AT_RISK_SHARE) state = "at_risk";
  else state = "on_track";
  return { state, dueAt, remainingMs, usedPct };
}

export type TicketPatch = {
  status: TicketStatus;
  firstResponseAt?: Date | null;
  resolvedAt?: Date | null;
  waitingSince?: Date | null;
  waitedMinutes?: number;
};

/**
 * ما يتغيّر عند نقل الطلب إلى حالة جديدة:
 * أول خروج من «جديد» هو أول رد، والانتظار يوقف الساعة، والحل يثبّت وقت الإغلاق، وإعادة الفتح تلغيه.
 */
export function transition(t: SlaClock, next: TicketStatus, now: Date): TicketPatch {
  const patch: TicketPatch = { status: next };
  if (next !== "open" && !t.firstResponseAt) patch.firstResponseAt = now;
  if (t.waitingSince && next !== "waiting") {
    patch.waitedMinutes = t.waitedMinutes + Math.round(Math.max(now.getTime() - t.waitingSince.getTime(), 0) / MINUTE);
    patch.waitingSince = null;
  }
  if (next === "waiting" && !t.waitingSince) patch.waitingSince = now;
  if (next === "resolved") patch.resolvedAt = t.resolvedAt ?? now;
  else if (t.resolvedAt) patch.resolvedAt = null;
  return patch;
}

/** «باقي 3 س» / «متأخر يوم و4 س» / «حُلّ في الموعد». */
export function slaLabel(sla: Sla): string {
  const span = formatSpan(Math.abs(sla.remainingMs));
  switch (sla.state) {
    case "met":
      return "حُلّ في الموعد";
    case "missed":
      return `حُلّ متأخراً ${span}`;
    case "paused":
      return "المهلة متوقفة";
    case "breached":
      return `متأخر ${span}`;
    default:
      return `باقي ${span}`;
  }
}

export function formatSpan(ms: number): string {
  const totalMinutes = Math.round(ms / MINUTE);
  if (totalMinutes < 60) return `${Math.max(totalMinutes, 1)} د`;
  const hoursTotal = Math.floor(totalMinutes / 60);
  if (hoursTotal < 24) return `${hoursTotal} س`;
  const d = Math.floor(hoursTotal / 24);
  const h = hoursTotal % 24;
  const days = d === 1 ? "يوم" : d === 2 ? "يومين" : `${d} أيام`;
  return h ? `${days} و${h} س` : days;
}

export type SupportSummary = {
  open: number;
  breached: number;
  atRisk: number;
  /** متوسط زمن أول رد بالساعات، للطلبات المفتوحة في الفترة. null إن لم يوجد. */
  avgFirstResponseHours: number | null;
  /** نسبة المحلول في موعده من المحلول في الفترة. null إن لم يُحل شيء. */
  metPct: number | null;
  resolvedInWindow: number;
};

/** مؤشرات الدعم: الآن، ولآخر windowDays يوماً. */
export function summarize(list: SlaClock[], hours: Partial<Record<string, number>> | null | undefined, now: Date, windowDays = 90): SupportSummary {
  const since = now.getTime() - windowDays * 24 * HOUR;
  let open = 0;
  let breached = 0;
  let atRisk = 0;
  let responseSum = 0;
  let responded = 0;
  let resolved = 0;
  let met = 0;
  for (const t of list) {
    const sla = computeSla(t, hours, now);
    if (!t.resolvedAt) {
      open++;
      if (sla.state === "breached") breached++;
      if (sla.state === "at_risk") atRisk++;
    } else if (t.resolvedAt.getTime() >= since) {
      resolved++;
      if (sla.state === "met") met++;
    }
    if (t.firstResponseAt && t.openedAt.getTime() >= since) {
      responseSum += t.firstResponseAt.getTime() - t.openedAt.getTime();
      responded++;
    }
  }
  return {
    open,
    breached,
    atRisk,
    avgFirstResponseHours: responded ? responseSum / responded / HOUR : null,
    metPct: resolved ? (met / resolved) * 100 : null,
    resolvedInWindow: resolved,
  };
}
