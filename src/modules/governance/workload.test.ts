import { describe, expect, it } from "vitest";
import { partnerLoads } from "./workload";

// الأسبوع الجاري يبدأ الأحد 13 ديسمبر 2026؛ النافذة: 15 نوفمبر حتى 12 ديسمبر.
const WEEK = "2026-12-13";
const partners = [
  { id: "a", name: "أويس", weeklyHours: 15 },
  { id: "b", name: "عبدالله", weeklyHours: 15 },
];
const log = (partnerId: string, date: string, hours: number) => ({ partnerId, date, hours });

describe("partnerLoads", () => {
  it("averages the four completed weeks and flags overload", () => {
    const logs = [log("a", "2026-11-15", 20), log("a", "2026-11-24", 20), log("a", "2026-11-30", 20), log("a", "2026-12-12", 20), log("b", "2026-12-01", 60)];
    const [a, b] = partnerLoads(partners, logs, WEEK);
    expect(a.weeks.map((w) => w.start)).toEqual(["2026-11-15", "2026-11-22", "2026-11-29", "2026-12-06"]);
    expect(a.weeks.map((w) => w.hours)).toEqual([20, 20, 20, 20]);
    expect(a.avg).toBe(20);
    expect(a.state).toBe("over");
    expect(a.overWeeks).toBe(4);
    // 60 ساعة في أسبوع واحد = متوسط 15: متوازن، لكن أسبوعاً واحداً تجاوز الحد.
    expect(b.avg).toBe(15);
    expect(b.state).toBe("ok");
    expect(b.overWeeks).toBe(1);
  });

  it("ignores the current week and anything before the window", () => {
    const logs = [log("a", "2026-12-13", 40), log("a", "2026-11-14", 40), log("a", "2026-12-01", 4)];
    const [a] = partnerLoads(partners, logs, WEEK);
    expect(a.avg).toBe(1);
    expect(a.state).toBe("under");
  });

  it("marks a partner with no logs as idle rather than under-loaded", () => {
    const [, b] = partnerLoads(partners, [log("a", "2026-12-01", 10)], WEEK);
    expect(b.state).toBe("idle");
  });

  it("skips partners without declared hours", () => {
    expect(partnerLoads([{ id: "c", name: "متعاون", weeklyHours: 0 }], [], WEEK)).toEqual([]);
  });
});
