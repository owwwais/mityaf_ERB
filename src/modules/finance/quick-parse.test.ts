import { describe, expect, it } from "vitest";
import { normalizeArabic, parseQuickExpense, type QuickContext } from "./quick-parse";

const ctx: QuickContext = {
  today: "2026-12-14",
  categories: [
    { value: "host", label: "استضافة وخوادم" },
    { value: "domains", label: "نطاقات" },
    { value: "tools", label: "أدوات واشتراكات برمجية" },
    { value: "ai", label: "ذكاء اصطناعي ونماذج" },
    { value: "marketing", label: "تسويق وإعلان" },
    { value: "travel", label: "مواصلات وضيافة" },
    { value: "other", label: "أخرى" },
  ],
  partners: [
    { value: "p-owais", label: "أويس" },
    { value: "p-abdullah", label: "عبدالله الرحبي" },
  ],
  projects: [
    { value: "pr-lamsa", label: "باقة الشريك التقني — عيادات لمسة" },
    { value: "pr-store", label: "متجر الورد" },
  ],
  myPartnerId: "p-owais",
};

describe("normalizeArabic", () => {
  it("unifies hamza, taa marbuta and alef maqsura", () => {
    expect(normalizeArabic("إعلانات الشركة على")).toBe("اعلانات الشركه علي");
  });
});

describe("parseQuickExpense", () => {
  it("reads a foreign amount, relative date and a tool subscription", () => {
    const r = parseQuickExpense("120 دولار فيقما أمس", ctx);
    expect(r).toMatchObject({ amount: 120, currency: "USD", date: "2026-12-13", categoryId: "tools", description: "فيقما", paidBy: undefined });
  });

  it("reads Arabic digits, SAR and the company treasury", () => {
    const r = parseQuickExpense("دفعت ٣٥٠ ريال استضافة السيرفر من حساب الشركة", ctx);
    expect(r).toMatchObject({ amount: 350, currency: "SAR", paidBy: null, categoryId: "host", description: "استضافة السيرفر" });
  });

  it("detects the partner who paid and the payment method", () => {
    const r = parseQuickExpense("عبدالله دفع 85 ضيافة اجتماع عميل كاش", ctx);
    expect(r).toMatchObject({ amount: 85, paidBy: "p-abdullah", method: "cash", categoryId: "travel", description: "ضيافة اجتماع عميل" });
  });

  it("reads a currency symbol glued to the number and an explicit day/month", () => {
    const r = parseQuickExpense("$49 Claude Pro 3/12", ctx);
    expect(r).toMatchObject({ amount: 49, currency: "USD", date: "2026-12-03", categoryId: "ai", description: "Claude Pro" });
  });

  it("puts a future day/month in the previous year", () => {
    expect(parseQuickExpense("20 ريال قهوة 25/12", ctx).date).toBe("2025-12-25");
  });

  it("links a project named after the word مشروع and keeps it out of the description", () => {
    const r = parseQuickExpense("قبل 3 أيام 1,250 ر.س إعلانات سناب لمشروع لمسة", ctx);
    expect(r).toMatchObject({ amount: 1250, currency: "SAR", date: "2026-12-11", projectId: "pr-lamsa", categoryId: "marketing", description: "إعلانات سناب" });
  });

  it("does not guess a project from a single shared word", () => {
    expect(parseQuickExpense("200 ورد للمكتب", ctx).projectId).toBeNull();
  });

  it("uses the signed-in partner for مني", () => {
    expect(parseQuickExpense("40 تاكسي مني", ctx)).toMatchObject({ paidBy: "p-owais", categoryId: "travel", description: "تاكسي" });
  });

  it("leaves the amount empty when there is no number", () => {
    const r = parseQuickExpense("دومين الموقع", ctx);
    expect(r).toMatchObject({ amount: null, categoryId: "domains", description: "دومين الموقع" });
  });
});
