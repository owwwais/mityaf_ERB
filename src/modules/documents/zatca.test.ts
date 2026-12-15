import { describe, expect, it } from "vitest";
import { isSaudiVatNumber, parseZatcaQr, zatcaQrPayload, zatcaTimestamp } from "./zatca";

describe("zatcaQrPayload", () => {
  it("matches the authority's published sample byte for byte", () => {
    // المثال المنشور في دليل الهيئة لمتطلبات رمز الاستجابة السريعة.
    const payload = zatcaQrPayload({
      sellerName: "Bobs Records",
      vatNumber: "310122393500003",
      issuedAt: new Date("2022-04-25T15:30:00Z"),
      total: 1000,
      vatTotal: 150,
    });
    expect(payload).toBe("AQxCb2JzIFJlY29yZHMCDzMxMDEyMjM5MzUwMDAwMwMUMjAyMi0wNC0yNVQxNTozMDowMFoEBzEwMDAuMDAFBjE1MC4wMA==");
  });

  it("encodes Arabic seller names as UTF-8 with byte lengths", () => {
    const payload = zatcaQrPayload({
      sellerName: "مطياف",
      vatNumber: "300000000000003",
      issuedAt: new Date("2026-12-14T09:05:07.123Z"),
      total: 1150,
      vatTotal: 150,
    });
    const bytes = Buffer.from(payload, "base64");
    expect(bytes[0]).toBe(1);
    expect(bytes[1]).toBe(10); // خمسة أحرف عربية × بايتان
    expect(parseZatcaQr(payload)).toEqual({
      1: "مطياف",
      2: "300000000000003",
      3: "2026-12-14T09:05:07Z",
      4: "1150.00",
      5: "150.00",
    });
  });

  it("rounds amounts to halalas", () => {
    const fields = parseZatcaQr(zatcaQrPayload({ sellerName: "x", vatNumber: "300000000000003", issuedAt: new Date(0), total: 99.995, vatTotal: 13.04347 }));
    expect(fields[4]).toBe("100.00");
    expect(fields[5]).toBe("13.04");
  });

  it("refuses a field longer than one length byte can describe", () => {
    expect(() => zatcaQrPayload({ sellerName: "م".repeat(130), vatNumber: "300000000000003", issuedAt: new Date(0), total: 1, vatTotal: 0 })).toThrow(RangeError);
  });
});

describe("helpers", () => {
  it("validates Saudi VAT numbers", () => {
    expect(isSaudiVatNumber("310122393500003")).toBe(true);
    expect(isSaudiVatNumber("31012239350000")).toBe(false);
    expect(isSaudiVatNumber("210122393500003")).toBe(false);
    expect(isSaudiVatNumber("310122393500004")).toBe(false);
  });
  it("formats the timestamp without milliseconds", () => {
    expect(zatcaTimestamp(new Date("2026-01-02T03:04:05.678Z"))).toBe("2026-01-02T03:04:05Z");
  });
});
