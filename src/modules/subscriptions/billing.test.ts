import { describe, expect, it } from "vitest";
import { addCycles, billingState, recurringRevenue } from "./billing";

const today = "2026-12-14";
const sub = (patch: Partial<Parameters<typeof billingState>[0]> = {}) => ({
  amount: 150,
  cycle: "monthly" as const,
  status: "active" as const,
  startDate: "2026-10-05",
  ...patch,
});

describe("addCycles", () => {
  it("adds months and keeps the day, clamping to the month's end", () => {
    expect(addCycles("2026-10-05", "monthly", 2)).toBe("2026-12-05");
    expect(addCycles("2026-01-31", "monthly", 1)).toBe("2026-02-28");
    expect(addCycles("2028-01-31", "monthly", 1)).toBe("2028-02-29");
    expect(addCycles("2026-03-15", "yearly", 1)).toBe("2027-03-15");
    expect(addCycles("2026-03-15", "monthly", 0)).toBe("2026-03-15");
  });
});

describe("billingState", () => {
  it("counts whole periods paid and moves the next due date", () => {
    const s = billingState(sub(), 300, today);
    expect(s.periodsPaid).toBe(2);
    expect(s.paidUntil).toBe("2026-12-05");
    expect(s.state).toBe("overdue");
    expect(s.periodsLate).toBe(1);
    expect(s.amountDue).toBe(150);
  });

  it("keeps a partial payment as credit toward the next period", () => {
    const s = billingState(sub(), 400, today);
    expect(s.credit).toBe(100);
    expect(s.amountDue).toBe(50);
  });

  it("is due soon within a week and fine after that", () => {
    expect(billingState(sub({ startDate: "2026-12-18" }), 0, today).state).toBe("due_soon");
    expect(billingState(sub(), 450, today).state).toBe("ok");
  });

  it("owes every period that has started and is unpaid", () => {
    const s = billingState(sub({ startDate: "2026-09-01" }), 0, today);
    // 1 سبتمبر، 1 أكتوبر، 1 نوفمبر، 1 ديسمبر
    expect(s.periodsLate).toBe(4);
    expect(s.amountDue).toBe(600);
  });

  it("asks nothing of paused, cancelled or not-yet-started subscriptions", () => {
    expect(billingState(sub({ status: "paused" }), 0, today).state).toBe("inactive");
    expect(billingState(sub({ status: "cancelled" }), 0, today).state).toBe("inactive");
    const trial = billingState(sub({ status: "trial", startDate: "2027-01-10" }), 0, today);
    expect(trial.state).toBe("trial");
    expect(trial.nextDue).toBe("2027-01-10");
  });
});

describe("recurringRevenue", () => {
  it("counts active subscriptions only, yearly as a twelfth", () => {
    const r = recurringRevenue([
      sub({ amount: 150 }),
      sub({ amount: 1200, cycle: "yearly" }),
      sub({ amount: 300, status: "paused" }),
      sub({ amount: 99, status: "trial" }),
    ]);
    expect(r.mrr).toBe(250);
    expect(r.arr).toBe(3000);
  });
});
