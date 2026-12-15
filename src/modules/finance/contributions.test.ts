import { describe, expect, it } from "vitest";
import { commitment, computeContributions } from "./contributions";

const partners = [
  { id: "a", name: "أويس", hourlyCost: 100 },
  { id: "b", name: "عبدالله", hourlyCost: 120 },
];

describe("computeContributions", () => {
  it("values time at each partner's own hourly cost and adds cash and assets", () => {
    const r = computeContributions({
      partners,
      hours: new Map([
        ["a", 30],
        ["b", 10],
      ]),
      entries: [
        { partnerId: "a", kind: "asset", value: 6000 },
        { partnerId: "b", kind: "cash", value: 1800 },
        { partnerId: "b", kind: "other", value: 200 },
      ],
    });
    const [a, b] = r.partners;
    expect(a).toMatchObject({ timeHours: 30, timeValue: 3000, cash: 0, assets: 6000, total: 9000 });
    expect(b).toMatchObject({ timeHours: 10, timeValue: 1200, cash: 1800, other: 200, total: 3200 });
    expect(r.total).toBe(12200);
    expect(a.sharePct + b.sharePct).toBeCloseTo(100, 5);
    expect(a.sharePct).toBeCloseTo(73.77, 1);
  });

  it("ignores entries of unknown partners and returns zero shares when empty", () => {
    const r = computeContributions({ partners, hours: new Map(), entries: [{ partnerId: "x", kind: "cash", value: 500 }] });
    expect(r.total).toBe(0);
    expect(r.partners.every((p) => p.sharePct === 0)).toBe(true);
  });
});

describe("commitment", () => {
  it("compares the recent weekly average with the declared hours", () => {
    expect(commitment(40, 4, 15)).toEqual({ weeklyAverage: 10, declared: 15, pct: 66.67 });
    expect(commitment(0, 4, 0)).toEqual({ weeklyAverage: 0, declared: 0, pct: 0 });
  });
});
