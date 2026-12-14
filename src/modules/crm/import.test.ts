import { describe, expect, it } from "vitest";
import { parseCsv } from "../finance/statement";
import { detectClientColumns, findExisting, matchOwner, parseValue, phoneKey, sourceFrom, stageFrom, toClients } from "./import";

// تصدير Notion كما هو: BOM، عناوين القاعدة، تاريخ بالإنجليزية، قيمة منسّقة.
const NOTION = `﻿العميل / الجهة,مرحلة البيع,اسم جهة الاتصال,المصدر,المنتج المهتم به,القيمة المتوقعة,موعد المتابعة,المسؤول,آخر تواصل,الاحتياج / المشكلة,البريد,الخطوة التالية,الهاتف,ملاحظات
مؤسسة الواحة العقارية,فاز,مدير الأملاك,إحالة,منصة إدارة الوحدات,"﷼9,000.00","December 20, 2026",عبدالله الرحبي,"December 1, 2026",متابعة الإيجارات يدوياً,Info@Waha.sa,توقيع العقد,+966 50 123 4567,"عميل مهم، يفضّل واتساب"
مقهى ركن,عرض مرسل,,محتوى,,,,,,,,,0551112222,
,جديد,,,,,,,,,,,,
شركة مسار,حالة غير معروفة,,موقع,,SAR 1500,,,,,,,,`;

describe("detectClientColumns", () => {
  it("maps every Notion CRM column", () => {
    const map = detectClientColumns(parseCsv(NOTION)[0]);
    expect(map).toMatchObject({ name: 0, stage: 1, contactName: 2, source: 3, interest: 4, expectedValue: 5, followUpDate: 6, owner: 7, lastContact: 8, need: 9, email: 10, nextStep: 11, phone: 12, notes: 13 });
  });

  it("accepts English headers and rejects files without a name column", () => {
    expect(detectClientColumns(["Company", "Status", "Phone"])).toEqual({ name: 0, stage: 1, phone: 2 });
    expect(detectClientColumns(["التاريخ", "المبلغ"])).toBeNull();
  });
});

describe("toClients", () => {
  const rows = parseCsv(NOTION);
  const list = toClients(rows, detectClientColumns(rows[0])!);

  it("skips rows without a name and keeps line numbers", () => {
    expect(list.map((c) => c.line)).toEqual([2, 3, 5]);
  });

  it("converts labels, dates, values and owners", () => {
    expect(list[0]).toMatchObject({
      name: "مؤسسة الواحة العقارية",
      stage: "won",
      source: "referral",
      expectedValue: 9000,
      followUpDate: "2026-12-20",
      lastContact: "2026-12-01",
      owner: "عبدالله الرحبي",
      email: "info@waha.sa",
      notes: "عميل مهم، يفضّل واتساب",
    });
    expect(list[1]).toMatchObject({ stage: "proposal", source: "content", expectedValue: 0, followUpDate: null });
    expect(list[2]).toMatchObject({ stage: "new", source: "other", expectedValue: 1500 });
  });
});

describe("helpers", () => {
  it("parses formatted values", () => {
    expect(parseValue("﷼9,000.50")).toBe(9000.5);
    expect(parseValue("٣٬٥٠٠ ريال")).toBe(3500);
    expect(parseValue("")).toBe(0);
  });

  it("reads stage and source labels loosely", () => {
    expect(stageFrom("عرض مُرسل")).toBe("proposal");
    expect(stageFrom("مرحلة لا نعرفها")).toBe("new");
    expect(stageFrom("تم التواصل")).toBe("contacted");
    expect(stageFrom("qualified")).toBe("qualified");
    expect(sourceFrom("")).toBe("direct");
    expect(sourceFrom("نموذج الموقع")).toBe("website");
  });

  it("matches phones in any format", () => {
    expect(phoneKey("+966 50 123 4567")).toBe(phoneKey("0501234567"));
    expect(phoneKey("١٢٣")).toBe("");
  });

  it("finds an existing client by name, email or phone", () => {
    const existing = [
      { id: "a", name: "مؤسسة الواحة العقارية", email: "", phone: "" },
      { id: "b", name: "عيادات لمسة", email: "hi@lamsa.sa", phone: "0559998888" },
    ];
    expect(findExisting({ name: "مؤسسه الواحه العقاريه", email: "", phone: "" }, existing)?.id).toBe("a");
    expect(findExisting({ name: "لمسة", email: "HI@lamsa.sa", phone: "" }, existing)?.id).toBe("b");
    expect(findExisting({ name: "x", email: "", phone: "+966 55 999 8888" }, existing)?.id).toBe("b");
    expect(findExisting({ name: "جديد", email: "", phone: "" }, existing)).toBeNull();
  });

  it("matches the Notion owner to a partner", () => {
    const partners = [
      { id: "p1", name: "أويس" },
      { id: "p2", name: "عبدالله" },
    ];
    expect(matchOwner("عبدالله الرحبي", partners)).toBe("p2");
    expect(matchOwner("اويس", partners)).toBe("p1");
    expect(matchOwner("", partners)).toBeNull();
  });
});
