import { describe, expect, it } from "vitest";
import { defaultSchedule, scheduleStatus } from "./installments";

const today = "2026-12-14";
const inst = (id: string, amount: number, dueDate: string | null, sort = 0) => ({ id, title: id, amount, dueDate, sort });

describe("defaultSchedule", () => {
  it("splits into a down payment and a final payment on delivery", () => {
    expect(defaultSchedule({ price: 9350, downPaymentPct: 50, startDate: today })).toEqual([
      { title: "دفعة مقدمة عند التعاقد", amount: 4675, dueDate: today },
      { title: "الدفعة النهائية عند التسليم", amount: 4675, dueDate: null },
    ]);
  });

  it("keeps the total exact when the split is uneven", () => {
    const [a, b] = defaultSchedule({ price: 1001, downPaymentPct: 30, startDate: today });
    expect(a.amount + b.amount).toBe(1001);
  });

  it("uses one payment when the down payment is all or nothing", () => {
    expect(defaultSchedule({ price: 2000, downPaymentPct: 100, startDate: today })).toEqual([
      { title: "كامل المبلغ عند التعاقد", amount: 2000, dueDate: today },
    ]);
    expect(defaultSchedule({ price: 2000, downPaymentPct: 0, startDate: today })).toEqual([
      { title: "كامل المبلغ عند التسليم", amount: 2000, dueDate: null },
    ]);
  });

  it("returns nothing for a free project", () => {
    expect(defaultSchedule({ price: 0, downPaymentPct: 50, startDate: today })).toEqual([]);
  });
});

describe("scheduleStatus", () => {
  it("marks linked payments and leaves the rest unpaid", () => {
    const s = scheduleStatus([inst("a", 1000, "2026-12-01"), inst("b", 1000, null, 1)], [{ amount: 1000, installmentId: "a" }], { today, projectDueDate: "2027-01-10" });
    expect(s.items.map((i) => i.status)).toEqual(["paid", "upcoming"]);
    expect(s.items[1].effectiveDue).toBe("2027-01-10");
    expect(s.paid).toBe(1000);
    expect(s.remaining).toBe(1000);
  });

  it("fills the earliest installments with payments that name none", () => {
    const s = scheduleStatus(
      [inst("late", 500, "2026-12-30", 1), inst("early", 500, "2026-12-01", 0)],
      [{ amount: 700, installmentId: null }],
      { today, projectDueDate: null },
    );
    const byId = Object.fromEntries(s.items.map((i) => [i.id, i]));
    expect(byId.early.status).toBe("paid");
    expect(byId.late.status).toBe("partial");
    expect(byId.late.remaining).toBe(300);
  });

  it("carries an overpayment on one installment to the next", () => {
    const s = scheduleStatus([inst("a", 500, "2026-12-01"), inst("b", 500, "2026-12-20", 1)], [{ amount: 800, installmentId: "a" }], { today, projectDueDate: null });
    expect(s.items[1].paid).toBe(300);
  });

  it("flags overdue and soon-due installments", () => {
    const s = scheduleStatus(
      [inst("over", 100, "2026-12-10"), inst("soon", 100, "2026-12-18", 1), inst("later", 100, "2027-02-01", 2), inst("open", 100, null, 3)],
      [],
      { today, projectDueDate: null },
    );
    expect(s.items.map((i) => i.status)).toEqual(["overdue", "due_soon", "upcoming", "undated"]);
    expect(s.items[0].daysLate).toBe(4);
    expect(s.overdue).toBe(100);
    expect(s.next?.id).toBe("over");
  });

  it("reports a schedule that does not match the price", () => {
    const s = scheduleStatus([inst("a", 1000, today)], [], { today, projectDueDate: null, price: 1500 });
    expect(s.mismatch).toBe(-500);
  });
});
