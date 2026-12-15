// رمز الاستجابة السريعة للفاتورة الضريبية المبسطة (المرحلة الأولى من الفوترة الإلكترونية، هيئة الزكاة والضريبة والجمارك).
// خمسة حقول بترميز TLV: الوسم (بايت) ثم الطول (بايت) ثم القيمة بـ UTF-8، والناتج كله بـ Base64.

export type ZatcaQrInput = {
  sellerName: string;
  vatNumber: string;
  /** لحظة الإصدار. */
  issuedAt: Date;
  /** إجمالي الفاتورة شاملاً الضريبة. */
  total: number;
  vatTotal: number;
};

/** الرقم الضريبي السعودي: 15 رقماً يبدأ بـ 3 وينتهي بـ 3. */
export const isSaudiVatNumber = (value: string) => /^3\d{13}3$/.test(value);

/** وقت الإصدار بصيغة ISO 8601 بتوقيت UTC وبلا أجزاء الثانية: 2026-12-14T18:30:00Z */
export const zatcaTimestamp = (at: Date) => at.toISOString().replace(/\.\d{3}Z$/, "Z");

const amount = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

function field(tag: number, value: string): Uint8Array {
  const bytes = new TextEncoder().encode(value);
  if (bytes.length > 255) throw new RangeError(`حقل الرمز ${tag} أطول من 255 بايت`);
  const out = new Uint8Array(bytes.length + 2);
  out[0] = tag;
  out[1] = bytes.length;
  out.set(bytes, 2);
  return out;
}

/** حمولة الرمز (Base64) كما تقرؤها تطبيقات الهيئة. */
export function zatcaQrPayload(input: ZatcaQrInput): string {
  const parts = [
    field(1, input.sellerName.trim()),
    field(2, input.vatNumber),
    field(3, zatcaTimestamp(input.issuedAt)),
    field(4, amount(input.total)),
    field(5, amount(input.vatTotal)),
  ];
  const all = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    all.set(p, offset);
    offset += p.length;
  }
  return Buffer.from(all).toString("base64");
}

/** فكّ الحمولة إلى حقولها: للاختبار وللتحقق من فاتورة صادرة. */
export function parseZatcaQr(payload: string): Record<number, string> {
  const bytes = Buffer.from(payload, "base64");
  const out: Record<number, string> = {};
  for (let i = 0; i + 1 < bytes.length; ) {
    const tag = bytes[i];
    const len = bytes[i + 1];
    out[tag] = new TextDecoder().decode(bytes.subarray(i + 2, i + 2 + len));
    i += 2 + len;
  }
  return out;
}
