import { describe, expect, it } from "vitest";
import { invoiceNumber, invoiceTitle, invoiceTotals, lineFromGross, lineFromNet, paymentDescription, quarterOf } from "./invoice";

describe("invoice lines", () => {
  it("adds VAT on top of a net price", () => {
    expect(lineFromNet("تصميم", 2, 500, 15)).toEqual({ description: "تصميم", quantity: 2, unitPrice: 500, net: 1000, vatPct: 15, vat: 150, total: 1150 });
  });

  it("splits a received amount into net and VAT without changing the total", () => {
    const line = lineFromGross("دفعة", 1150, 15);
    expect(line).toMatchObject({ net: 1000, vat: 150, total: 1150, quantity: 1 });
    const odd = lineFromGross("دفعة", 999.99, 15);
    expect(odd.net).toBe(869.56);
    expect(odd.vat).toBe(130.43);
    expect(odd.net + odd.vat).toBeCloseTo(999.99, 10);
  });

  it("has no VAT when the seller is not registered", () => {
    expect(lineFromGross("دفعة", 700, 0)).toMatchObject({ net: 700, vat: 0, total: 700 });
  });

  it("sums lines to halalas", () => {
    expect(invoiceTotals([lineFromNet("أ", 1, 333.33, 15), lineFromNet("ب", 3, 0.1, 15)])).toEqual({ subtotal: 333.63, vat: 50.05, total: 383.68 });
  });
});

describe("document identity", () => {
  it("numbers invoices and credit notes from one sequence", () => {
    expect(invoiceNumber("invoice", 12)).toBe("INV-00012");
    expect(invoiceNumber("credit_note", 13)).toBe("CN-00013");
  });

  it("names the document by registration and buyer", () => {
    expect(invoiceTitle("invoice", true, "")).toBe("فاتورة ضريبية مبسطة");
    expect(invoiceTitle("invoice", true, "310122393500003")).toBe("فاتورة ضريبية");
    expect(invoiceTitle("invoice", false, "310122393500003")).toBe("فاتورة");
    expect(invoiceTitle("credit_note", true, "")).toBe("إشعار دائن ضريبي");
  });

  it("describes a payment", () => {
    expect(paymentDescription({ kind: "down_payment", projectName: "متجر الورد", subscriptionLabel: null, installmentTitle: "الدفعة المقدمة" })).toBe(
      "دفعة مقدمة — مشروع متجر الورد (الدفعة المقدمة)",
    );
    expect(paymentDescription({ kind: "subscription", projectName: null, subscriptionLabel: "الصيانة الشهرية" })).toBe("اشتراك: الصيانة الشهرية");
    expect(paymentDescription({ kind: "other", projectName: null, subscriptionLabel: null, notes: "استشارة ساعتين" })).toBe("أخرى — استشارة ساعتين");
    expect(paymentDescription({ kind: "weird", projectName: null, subscriptionLabel: null })).toBe("دفعة");
  });
});

describe("quarterOf", () => {
  it("returns the VAT quarter with an exclusive end", () => {
    expect(quarterOf("2026-12-15")).toEqual({ from: "2026-10-01", to: "2027-01-01", label: "الربع الرابع 2026" });
    expect(quarterOf("2026-01-01")).toEqual({ from: "2026-01-01", to: "2026-04-01", label: "الربع الأول 2026" });
    expect(quarterOf("2026-06-30")).toEqual({ from: "2026-04-01", to: "2026-07-01", label: "الربع الثاني 2026" });
  });
});
