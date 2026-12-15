import { describe, expect, it } from "vitest";
import { evaluateHypotheses, type HypothesisData, type HypothesisKey } from "./hypotheses";

const empty: HypothesisData = { interviews: [], invoiceAnswers: [], quotes: [], delivered: [] };
const pick = (d: Partial<HypothesisData>, key: HypothesisKey) => evaluateHypotheses({ ...empty, ...d }).find((h) => h.key === key)!;
const times = <T,>(n: number, v: T): T[] => Array.from({ length: n }, () => v);
const project = (p: Partial<HypothesisData["delivered"][number]> = {}): HypothesisData["delivered"][number] => ({
  serviceId: "s1",
  basedOnProduct: false,
  estimatedHours: 100,
  hours: 100,
  onTime: true,
  price: 10000,
  cost: 6000,
  ...p,
});

describe("evaluateHypotheses", () => {
  it("reports every hypothesis as untested without data", () => {
    const all = evaluateHypotheses(empty);
    expect(all.map((h) => h.key)).toEqual(["pain", "price", "capacity", "products", "invoice", "margin", "conversion"]);
    expect(all.every((h) => h.status === "untested")).toBe(true);
  });

  describe("pain (7 of 10 interviews)", () => {
    it("is met as soon as 7 confirm, even before 10 interviews", () => {
      expect(pick({ interviews: [...times(7, true), false] }, "pain").status).toBe("met");
    });
    it("fails once 4 do not confirm, since 7 of 10 is out of reach", () => {
      expect(pick({ interviews: [true, ...times(4, false)] }, "pain").status).toBe("not_met");
    });
    it("is still testing in between", () => {
      const r = pick({ interviews: [true, true, false, null] }, "pain");
      expect(r.status).toBe("testing");
      expect(r.progress).toEqual({ value: 4, target: 10, label: "المقابلات" });
      expect(r.note).toContain("1");
    });
    it("uses the 70% ratio beyond 10 interviews", () => {
      expect(pick({ interviews: [...times(8, true), ...times(4, false)] }, "pain").status).toBe("not_met");
      expect(pick({ interviews: [...times(9, true), ...times(3, false)] }, "pain").status).toBe("met");
    });
  });

  describe("price (2 acceptances with the down payment paid)", () => {
    it("does not count an acceptance until its down payment arrives", () => {
      const r = pick({ quotes: [{ outcome: "accepted", downPaid: true }, { outcome: "accepted", downPaid: false }] }, "price");
      expect(r.status).toBe("testing");
      expect(r.note).toContain("تنتظر دفعتها");
    });
    it("is met with two paid acceptances", () => {
      expect(pick({ quotes: times(2, { outcome: "accepted" as const, downPaid: true }) }, "price").status).toBe("met");
    });
    it("fails when three quotes closed with fewer than two paid acceptances", () => {
      const quotes = [{ outcome: "accepted" as const, downPaid: true }, { outcome: "rejected" as const, downPaid: false }, { outcome: "expired" as const, downPaid: false }];
      expect(pick({ quotes }, "price").status).toBe("not_met");
    });
  });

  describe("capacity (on time, overrun ≤ 20%)", () => {
    it("passes a project 20% over estimate and delivered on time", () => {
      expect(pick({ delivered: [project({ hours: 120 })] }, "capacity").status).toBe("met");
    });
    it("fails a late project or a 21% overrun", () => {
      expect(pick({ delivered: [project({ onTime: false })] }, "capacity").status).toBe("not_met");
      expect(pick({ delivered: [project({ hours: 121 })] }, "capacity").status).toBe("not_met");
    });
    it("judges a project without a delivery date by hours alone and says so", () => {
      const r = pick({ delivered: [project({ onTime: null })] }, "capacity");
      expect(r.status).toBe("met");
      expect(r.note).toContain("بالساعات وحدها");
    });
    it("needs most projects to pass", () => {
      expect(pick({ delivered: [project(), project({ hours: 150 })] }, "capacity").status).toBe("not_met");
      expect(pick({ delivered: [project(), project(), project({ hours: 150 })] }, "capacity").status).toBe("met");
    });
  });

  describe("products (30% fewer hours than from scratch, same service)", () => {
    it("waits for a scratch project in the same service", () => {
      const r = pick({ delivered: [project({ basedOnProduct: true }), project({ serviceId: "s2" })] }, "products");
      expect(r.status).toBe("testing");
    });
    it("compares average hours within a service", () => {
      const delivered = [project({ basedOnProduct: true, hours: 60 }), project({ hours: 100 }), project({ hours: 100 })];
      const r = pick({ delivered }, "products");
      expect(r.status).toBe("met");
      expect(r.measure).toContain("40٪");
    });
    it("fails when the saving is under 30%", () => {
      expect(pick({ delivered: [project({ basedOnProduct: true, hours: 80 }), project()] }, "products").status).toBe("not_met");
    });
  });

  describe("invoice (5 of 10 need a tax invoice)", () => {
    it("is met with five yes answers", () => {
      const r = pick({ invoiceAnswers: [...times(5, true), false] }, "invoice");
      expect(r.status).toBe("met");
      expect(r.note).toContain("أولوية فورية");
    });
    it("fails once six say no", () => {
      expect(pick({ invoiceAnswers: times(6, false) }, "invoice").status).toBe("not_met");
    });
  });

  describe("margin (≥ 30% after founders' time)", () => {
    it("weights the margin by price", () => {
      const r = pick({ delivered: [project({ price: 10000, cost: 6000 }), project({ price: 30000, cost: 18000 })] }, "margin");
      expect(r.status).toBe("met");
      expect(r.measure).toContain("40٪");
    });
    it("fails under 30%", () => {
      expect(pick({ delivered: [project({ price: 10000, cost: 7500 })] }, "margin").status).toBe("not_met");
    });
  });

  describe("conversion (30% of closed quotes)", () => {
    const q = (outcome: "accepted" | "rejected" | "expired" | "pending") => ({ outcome, downPaid: false });
    it("waits for five closed quotes", () => {
      expect(pick({ quotes: [q("accepted"), q("rejected"), q("pending")] }, "conversion").status).toBe("testing");
    });
    it("ignores pending quotes in the rate", () => {
      const r = pick({ quotes: [q("accepted"), q("accepted"), q("rejected"), q("rejected"), q("expired"), q("pending")] }, "conversion");
      expect(r.status).toBe("met");
      expect(r.measure).toContain("40٪");
    });
    it("warns above 60%", () => {
      const r = pick({ quotes: [q("accepted"), q("accepted"), q("accepted"), q("accepted"), q("rejected")] }, "conversion");
      expect(r.note).toContain("بأرخص");
    });
  });
});
