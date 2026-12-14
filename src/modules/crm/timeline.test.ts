import { describe, expect, it } from "vitest";
import { buildTimeline, type TimelineSource } from "./timeline";

const d = (iso: string) => new Date(iso);
const src: TimelineSource = {
  client: { id: "c1", name: "متجر زاد", createdAt: d("2026-11-01T07:00:00Z") },
  activities: [
    { id: "a1", kind: "call", date: "2026-11-03", summary: "مكالمة تعرّف", createdAt: d("2026-11-05T10:00:00Z"), userName: "أويس" },
    { id: "a2", kind: "whatsapp", date: "2026-11-10", summary: "أرسلنا العرض", createdAt: d("2026-11-10T15:30:00Z"), userName: null },
  ],
  stageLog: [{ id: "s1", summary: "نقل «متجر زاد» إلى «عرض مرسل»", actorName: "عبدالله", createdAt: d("2026-11-10T15:00:00Z") }],
  quotes: [{ id: "q1", number: "Q-2026-004", title: "نظام ولاء", price: 8000, createdAt: d("2026-11-09T09:00:00Z"), sentAt: d("2026-11-10T14:00:00Z"), firstViewedAt: d("2026-11-11T08:00:00Z"), acceptedAt: null, acceptedByName: null }],
  projects: [],
  payments: [{ id: "p1", date: "2026-11-20", amount: 4000, projectName: "نظام ولاء", createdAt: d("2026-11-22T09:00:00Z") }],
  tickets: [{ id: "t1", title: "مشكلة دخول", openedAt: d("2026-11-25T06:00:00Z"), resolvedAt: d("2026-11-25T09:00:00Z") }],
};

describe("buildTimeline", () => {
  const events = buildTimeline(src);

  it("orders every source newest first", () => {
    expect(events.map((e) => e.key)).toEqual([
      "ticket-done-t1",
      "ticket-t1",
      "payment-p1",
      "quote-viewed-q1",
      "activity-a2",
      "stage-s1",
      "quote-sent-q1",
      "quote-q1",
      "activity-a1",
      "created-c1",
    ]);
  });

  it("places back-dated entries at midday of their own day", () => {
    const call = events.find((e) => e.key === "activity-a1")!;
    expect(call.day).toBe("2026-11-03");
    expect(call.at).toBe("2026-11-03T09:00:00.000Z");
    const sameDay = events.find((e) => e.key === "activity-a2")!;
    expect(sameDay.at).toBe("2026-11-10T15:30:00.000Z");
  });

  it("links and labels events", () => {
    expect(events.find((e) => e.key === "quote-q1")).toMatchObject({ amount: 8000, href: "/pricing/q1", title: "عرض سعر Q-2026-004: نظام ولاء" });
    expect(events.find((e) => e.key === "ticket-t1")?.href).toBe("/support#ticket-t1");
    expect(events.find((e) => e.key === "activity-a1")).toMatchObject({ activityId: "a1", by: "أويس", sub: "call" });
  });
});
