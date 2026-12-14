import { describe, expect, it } from "vitest";
import { billingState } from "../subscriptions/billing";
import { costOccurrences, forecastCash, subscriptionOccurrences, type ForecastInput } from "./forecast";

// الاثنين 14 ديسمبر 2026؛ الأسبوع يبدأ الأحد 13 ديسمبر.
const today = "2026-12-14";
const base: ForecastInput = { today, weeks: 13, startingCash: 1000, installments: [], subscriptions: [], costs: [], variableWeekly: 0, opportunities: [] };

describe("costOccurrences", () => {
  const end = "2027-03-13";
  it("monthly cost recorded last month recurs on the same day", () => {
    const occ = costOccurrences({ name: "استضافة", amount: 100, cycle: "monthly", lastPaid: "2026-11-20" }, today, end);
    expect(occ.map((o) => o.date)).toEqual(["2026-12-20", "2027-01-20", "2027-02-20"]);
  });
  it("a missed monthly cost is due today once, then keeps its day", () => {
    const occ = costOccurrences({ name: "أدوات", amount: 50, cycle: "monthly", lastPaid: "2026-10-05" }, today, end);
    expect(occ.map((o) => o.date)).toEqual([today, "2027-01-05", "2027-02-05", "2027-03-05"]);
  });
  it("a yearly cost falls on its anniversary only", () => {
    const occ = costOccurrences({ name: "نطاق", amount: 120, cycle: "yearly", lastPaid: "2026-02-01" }, today, end);
    expect(occ).toEqual([{ date: "2027-02-01", amount: 120, estimated: false }]);
  });
  it("a yearly cost never recorded becomes a monthly provision", () => {
    const occ = costOccurrences({ name: "نطاق", amount: 120, cycle: "yearly", lastPaid: null }, today, end);
    expect(occ.map((o) => o.amount)).toEqual([10, 10, 10]);
    expect(occ.every((o) => o.estimated)).toBe(true);
  });
  it("a monthly cost never recorded is due now", () => {
    const occ = costOccurrences({ name: "اشتراك", amount: 30, cycle: "monthly", lastPaid: null }, today, end);
    expect(occ[0]).toEqual({ date: today, amount: 30, estimated: false });
  });
});

describe("subscriptionOccurrences", () => {
  const end = "2027-03-13";
  it("lists each monthly billing date after the paid period", () => {
    const billing = billingState({ amount: 500, cycle: "monthly", status: "active", startDate: "2026-11-20" }, 500, today);
    const occ = subscriptionOccurrences({ amount: 500, cycle: "monthly", billing, label: "باقة" }, today, end);
    expect(occ.overdue).toBe(0);
    expect(occ.dates.map((d) => d.date)).toEqual(["2026-12-20", "2027-01-20", "2027-02-20"]);
  });
  it("separates overdue periods from upcoming ones", () => {
    const billing = billingState({ amount: 500, cycle: "monthly", status: "active", startDate: "2026-10-01" }, 0, today);
    const occ = subscriptionOccurrences({ amount: 500, cycle: "monthly", billing, label: "باقة" }, today, end);
    expect(occ.overdue).toBe(1500);
    expect(occ.dates[0].date).toBe("2027-01-01");
  });
  it("partial credit reduces the next billing", () => {
    const billing = billingState({ amount: 500, cycle: "monthly", status: "active", startDate: "2026-11-20" }, 700, today);
    const occ = subscriptionOccurrences({ amount: 500, cycle: "monthly", billing, label: "باقة" }, today, end);
    expect(occ.dates[0]).toEqual({ date: "2026-12-20", amount: 300 });
    expect(occ.dates[1].amount).toBe(500);
  });
  it("paused subscriptions bring nothing", () => {
    const billing = billingState({ amount: 500, cycle: "monthly", status: "paused", startDate: "2026-01-01" }, 0, today);
    expect(subscriptionOccurrences({ amount: 500, cycle: "monthly", billing, label: "باقة" }, today, end)).toEqual({ overdue: 0, dates: [] });
  });
  it("a trial bills from its start date", () => {
    const billing = billingState({ amount: 900, cycle: "yearly", status: "trial", startDate: "2027-01-10" }, 0, today);
    const occ = subscriptionOccurrences({ amount: 900, cycle: "yearly", billing, label: "تجربة" }, today, end);
    expect(occ.dates).toEqual([{ date: "2027-01-10", amount: 900 }]);
  });
});

describe("forecastCash", () => {
  it("covers 13 weeks starting on this week's Sunday", () => {
    const f = forecastCash(base);
    expect(f.weeks).toHaveLength(13);
    expect(f.start).toBe("2026-12-13");
    expect(f.weeks[12].end).toBe("2027-03-13");
    expect(f.endBalance).toBe(1000);
    expect(f.firstNegative).toBeNull();
  });

  it("places installments in their week and keeps overdue and undated ones out of the balance", () => {
    const f = forecastCash({
      ...base,
      installments: [
        { dueDate: "2026-12-30", remaining: 2000, label: "دفعة أولى" },
        { dueDate: "2026-12-01", remaining: 700, label: "متأخر" },
        { dueDate: null, remaining: 400, label: "عند التسليم" },
        { dueDate: "2027-06-01", remaining: 999, label: "بعيد" },
        { dueDate: "2027-01-05", remaining: 0, label: "مدفوع" },
      ],
    });
    expect(f.weeks[2].inflow).toBe(2000);
    expect(f.endBalance).toBe(3000);
    expect(f.overdue.map((o) => o.amount)).toEqual([700]);
    expect(f.weeks[0].upside).toBe(700);
    expect(f.endBalanceWithUpside).toBe(3700);
    expect(f.undated).toEqual({ count: 1, total: 400 });
    expect(f.totals.installment).toBe(2000);
  });

  it("prorates variable spending in the current week and flags the first negative week", () => {
    const f = forecastCash({ ...base, startingCash: 500, variableWeekly: 140 });
    // بقي من الأسبوع الجاري 6 أيام من 7.
    expect(f.weeks[0].outflow).toBe(120);
    expect(f.weeks[1].outflow).toBe(140);
    // 500 − 120 − 140 − 140 − 140 = −40 في الأسبوع الرابع.
    expect(f.firstNegative).toBe(3);
    expect(f.lowest.weekIndex).toBe(12);
  });

  it("weights opportunities and leaves them out of the certain balance", () => {
    const f = forecastCash({
      ...base,
      opportunities: [
        { amount: 5000, probability: 0.3, expectedDate: "2026-12-28", label: "عرض" },
        { amount: 5000, probability: 0.3, expectedDate: "2027-08-01", label: "بعيد" },
      ],
    });
    expect(f.weeks[2].upside).toBe(1500);
    expect(f.endBalance).toBe(1000);
    expect(f.endBalanceWithUpside).toBe(2500);
    expect(f.totals.opportunity).toBe(1500);
  });

  it("subtracts recurring costs and adds subscriptions", () => {
    const billing = billingState({ amount: 300, cycle: "monthly", status: "active", startDate: "2026-12-15" }, 0, today);
    const f = forecastCash({
      ...base,
      subscriptions: [{ amount: 300, cycle: "monthly", billing, label: "باقة" }],
      costs: [{ name: "استضافة", amount: 100, cycle: "monthly", lastPaid: "2026-11-20" }],
    });
    expect(f.totals.subscription).toBe(900);
    expect(f.totals.cost).toBe(300);
    expect(f.endBalance).toBe(1600);
    // 15 ديسمبر في الأسبوع الجاري، و20 ديسمبر أحدٌ يبدأ الأسبوع التالي.
    expect(f.weeks[0].items.map((i) => i.kind)).toEqual(["subscription"]);
    expect(f.weeks[1].items.map((i) => i.kind)).toEqual(["cost"]);
  });
});
