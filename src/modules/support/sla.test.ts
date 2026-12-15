import { describe, expect, it } from "vitest";
import { computeSla, formatSpan, slaHoursFor, slaLabel, summarize, transition, type SlaClock } from "./sla";

const at = (iso: string) => new Date(iso);
const base: SlaClock = { priority: "high", status: "open", openedAt: at("2026-12-01T08:00:00Z"), firstResponseAt: null, resolvedAt: null, waitingSince: null, waitedMinutes: 0 };
const H = { urgent: 4, high: 24, normal: 72, low: 168 };

describe("slaHoursFor", () => {
  it("uses settings, falling back to defaults for missing or invalid values", () => {
    expect(slaHoursFor("urgent", { urgent: 2 })).toBe(2);
    expect(slaHoursFor("urgent", { urgent: 0 })).toBe(4);
    expect(slaHoursFor("low", {})).toBe(168);
    expect(slaHoursFor("weird", H)).toBe(72);
    expect(slaHoursFor("high", null)).toBe(24);
  });
});

describe("computeSla", () => {
  it("is on track early in the window", () => {
    const s = computeSla(base, H, at("2026-12-01T10:00:00Z"));
    expect(s.state).toBe("on_track");
    expect(s.dueAt.toISOString()).toBe("2026-12-02T08:00:00.000Z");
    expect(s.remainingMs).toBe(22 * 3_600_000);
  });

  it("is at risk in the last quarter and breached after the deadline", () => {
    expect(computeSla(base, H, at("2026-12-02T03:00:00Z")).state).toBe("at_risk");
    const late = computeSla(base, H, at("2026-12-02T11:00:00Z"));
    expect(late.state).toBe("breached");
    expect(late.remainingMs).toBe(-3 * 3_600_000);
    expect(slaLabel(late)).toBe("متأخر 3 س");
  });

  it("pauses while waiting for the client and extends the deadline by the wait", () => {
    const waiting = { ...base, status: "waiting", waitingSince: at("2026-12-01T20:00:00Z"), waitedMinutes: 60 };
    const s = computeSla(waiting, H, at("2026-12-03T20:00:00Z"));
    expect(s.state).toBe("paused");
    // 24 س مهلة + ساعة سابقة + 48 س انتظار جارٍ
    expect(s.dueAt.toISOString()).toBe("2026-12-04T09:00:00.000Z");
  });

  it("judges resolved tickets against the deadline at resolution time", () => {
    const met = computeSla({ ...base, status: "resolved", resolvedAt: at("2026-12-01T20:00:00Z") }, H, at("2026-12-10T00:00:00Z"));
    expect(met.state).toBe("met");
    expect(slaLabel(met)).toBe("حُلّ في الموعد");
    const missed = computeSla({ ...base, status: "resolved", resolvedAt: at("2026-12-03T10:00:00Z") }, H, at("2026-12-10T00:00:00Z"));
    expect(missed.state).toBe("missed");
    expect(slaLabel(missed)).toBe("حُلّ متأخراً يوم و2 س");
  });
});

describe("transition", () => {
  const now = at("2026-12-01T09:30:00Z");
  it("stamps the first response when work starts, once", () => {
    expect(transition(base, "in_progress", now)).toEqual({ status: "in_progress", firstResponseAt: now });
    expect(transition({ ...base, firstResponseAt: at("2026-12-01T09:00:00Z") }, "waiting", now)).toEqual({ status: "waiting", waitingSince: now });
  });

  it("adds the wait to the paused total when leaving waiting", () => {
    const waiting = { ...base, status: "waiting", firstResponseAt: base.openedAt, waitingSince: at("2026-12-01T08:30:00Z"), waitedMinutes: 15 };
    expect(transition(waiting, "in_progress", now)).toEqual({ status: "in_progress", waitedMinutes: 75, waitingSince: null });
  });

  it("resolves and reopens", () => {
    const r = transition({ ...base, firstResponseAt: base.openedAt }, "resolved", now);
    expect(r).toEqual({ status: "resolved", resolvedAt: now });
    expect(transition({ ...base, status: "resolved", firstResponseAt: base.openedAt, resolvedAt: now }, "in_progress", now)).toEqual({ status: "in_progress", resolvedAt: null });
  });
});

describe("formatSpan", () => {
  it("formats minutes, hours and days in Arabic", () => {
    expect(formatSpan(20 * 60_000)).toBe("20 د");
    expect(formatSpan(0)).toBe("1 د");
    expect(formatSpan(5 * 3_600_000)).toBe("5 س");
    expect(formatSpan(48 * 3_600_000)).toBe("يومين");
    expect(formatSpan(77 * 3_600_000)).toBe("3 أيام و5 س");
  });
});

describe("summarize", () => {
  it("counts open, breached and SLA met rate over the window", () => {
    const now = at("2026-12-10T00:00:00Z");
    const list: SlaClock[] = [
      { ...base, openedAt: at("2026-12-09T20:00:00Z"), firstResponseAt: at("2026-12-09T22:00:00Z"), status: "in_progress" },
      { ...base, openedAt: at("2026-12-05T00:00:00Z") },
      { ...base, openedAt: at("2026-12-01T00:00:00Z"), firstResponseAt: at("2026-12-01T04:00:00Z"), resolvedAt: at("2026-12-01T10:00:00Z"), status: "resolved" },
      { ...base, openedAt: at("2026-12-02T00:00:00Z"), resolvedAt: at("2026-12-04T00:00:00Z"), status: "resolved" },
    ];
    const s = summarize(list, H, now);
    expect(s.open).toBe(2);
    expect(s.breached).toBe(1);
    expect(s.resolvedInWindow).toBe(2);
    expect(s.metPct).toBe(50);
    expect(s.avgFirstResponseHours).toBe(3);
  });
});
