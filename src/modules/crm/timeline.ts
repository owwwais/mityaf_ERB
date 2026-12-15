// الخط الزمني للعميل: كل ما حدث معه من مصادر متفرقة، مرتباً من الأحدث.
// منطق صافٍ يُبنى من صفوف جاهزة، مختبر في timeline.test.ts.

import { riyadhDay } from "../../lib/format";

export type TimelineKind = "activity" | "stage" | "created" | "quote" | "project" | "payment" | "ticket";

export type TimelineEvent = {
  key: string;
  kind: TimelineKind;
  /** نوع فرعي للأيقونة: call/whatsapp/... أو sent/viewed/accepted/... */
  sub?: string;
  /** لحظة الترتيب (ISO). */
  at: string;
  /** يوم العرض YYYY-MM-DD بتوقيت الرياض. */
  day: string;
  title: string;
  detail?: string;
  by?: string | null;
  href?: string;
  amount?: number;
  /** معرف السجل القابل للحذف (ملاحظات التواصل فقط). */
  activityId?: string;
};

export type TimelineSource = {
  client: { id: string; name: string; createdAt: Date };
  activities: { id: string; kind: string; date: string; summary: string; createdAt: Date; userName: string | null }[];
  stageLog: { id: string; summary: string; actorName: string; createdAt: Date }[];
  quotes: { id: string; number: string; title: string; price: number; createdAt: Date; sentAt: Date | null; firstViewedAt: Date | null; acceptedAt: Date | null; acceptedByName: string | null }[];
  projects: { id: string; name: string; price: number; createdAt: Date }[];
  payments: { id: string; date: string; amount: number; projectName: string | null; createdAt: Date }[];
  tickets: { id: string; title: string; openedAt: Date; resolvedAt: Date | null }[];
};

/** يوم بلا وقت: نأخذ وقت الإدخال إن كان في اليوم نفسه، وإلا منتصف اليوم بتوقيت الرياض. */
function dayInstant(day: string, createdAt: Date): string {
  return riyadhDay(createdAt) === day ? createdAt.toISOString() : new Date(`${day}T12:00:00+03:00`).toISOString();
}

const at = (d: Date) => ({ at: d.toISOString(), day: riyadhDay(d) });

export function buildTimeline(src: TimelineSource): TimelineEvent[] {
  const events: TimelineEvent[] = [{ key: `created-${src.client.id}`, kind: "created", title: "أُضيف العميل إلى النظام", ...at(src.client.createdAt) }];

  for (const a of src.activities) {
    events.push({ key: `activity-${a.id}`, kind: "activity", sub: a.kind, at: dayInstant(a.date, a.createdAt), day: a.date, title: a.summary, by: a.userName, activityId: a.id });
  }
  for (const s of src.stageLog) {
    events.push({ key: `stage-${s.id}`, kind: "stage", title: s.summary, by: s.actorName, ...at(s.createdAt) });
  }
  for (const q of src.quotes) {
    const href = `/pricing/${q.id}`;
    events.push({ key: `quote-${q.id}`, kind: "quote", sub: "created", title: `عرض سعر ${q.number}: ${q.title}`, amount: q.price, href, ...at(q.createdAt) });
    if (q.sentAt) events.push({ key: `quote-sent-${q.id}`, kind: "quote", sub: "sent", title: `أُرسل العرض ${q.number}`, href, ...at(q.sentAt) });
    if (q.firstViewedAt) events.push({ key: `quote-viewed-${q.id}`, kind: "quote", sub: "viewed", title: `فتح العميل العرض ${q.number}`, href, ...at(q.firstViewedAt) });
    if (q.acceptedAt) {
      events.push({ key: `quote-accepted-${q.id}`, kind: "quote", sub: "accepted", title: `قبِل العميل العرض ${q.number}`, detail: q.acceptedByName ? `باسم ${q.acceptedByName}` : undefined, amount: q.price, href, ...at(q.acceptedAt) });
    }
  }
  for (const p of src.projects) {
    events.push({ key: `project-${p.id}`, kind: "project", title: `بدأ مشروع «${p.name}»`, amount: p.price, href: `/projects/${p.id}`, ...at(p.createdAt) });
  }
  for (const p of src.payments) {
    events.push({ key: `payment-${p.id}`, kind: "payment", title: "دفعة مستلمة", detail: p.projectName ?? undefined, amount: p.amount, at: dayInstant(p.date, p.createdAt), day: p.date });
  }
  for (const t of src.tickets) {
    const href = `/support#ticket-${t.id}`;
    events.push({ key: `ticket-${t.id}`, kind: "ticket", sub: "opened", title: `طلب دعم: ${t.title}`, href, ...at(t.openedAt) });
    if (t.resolvedAt) events.push({ key: `ticket-done-${t.id}`, kind: "ticket", sub: "resolved", title: `حُلّ طلب الدعم: ${t.title}`, href, ...at(t.resolvedAt) });
  }
  return events.sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
}
