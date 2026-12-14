import { describe, expect, it } from "vitest";
import { missingRequired, sendChecklist, type ChecklistInput } from "./checklist";

const complete: ChecklistInput = {
  title: "تطبيق",
  clientId: "c1",
  validUntil: "2026-12-28",
  scopeIncluded: "التطبيق ولوحة التحكم",
  scopeExcluded: "الربط مع نقاط البيع",
  billing: "one_time",
  downPaymentPct: 50,
  items: [{ title: "تطوير", hours: 20, acceptance: "يعمل على أندرويد وآيفون" }],
};
const ctx = { today: "2026-12-14", marginOk: true };

describe("sendChecklist", () => {
  it("passes a complete quote", () => {
    const items = sendChecklist(complete, { finalPrice: 7000 }, ctx);
    expect(items.every((i) => i.ok)).toBe(true);
    expect(missingRequired(items)).toEqual([]);
  });

  it("lists what is missing and keeps soft items optional", () => {
    const items = sendChecklist(
      { ...complete, clientId: null, scopeExcluded: " ", validUntil: "2026-12-01", downPaymentPct: 0, items: [{ title: "تطوير", hours: 20 }, { title: "", hours: 0 }] },
      { finalPrice: 7000 },
      { ...ctx, marginOk: false },
    );
    expect(missingRequired(items).map((i) => i.key)).toEqual(["client", "excluded", "valid", "margin"]);
    const acceptance = items.find((i) => i.key === "acceptance")!;
    expect(acceptance.ok).toBe(false);
    expect(acceptance.required).toBe(false);
    expect(acceptance.hint).toBe("1 من 1 بلا معيار.");
    expect(items.find((i) => i.key === "down")!.ok).toBe(false);
  });

  it("does not ask monthly packages for a down payment", () => {
    const items = sendChecklist({ ...complete, billing: "monthly", downPaymentPct: 0 }, { finalPrice: 900 }, ctx);
    expect(items.find((i) => i.key === "down")!.ok).toBe(true);
  });
});
