// حساب الفاتورة: صافي البند وضريبته وإجماليه، ونوع المستند ورقمه. منطق خالص مُختبَر.

import { PAYMENT_KINDS, type PaymentKind } from "../finance/constants";

export type InvoiceKind = "invoice" | "credit_note";

export type InvoiceLine = {
  description: string;
  quantity: number;
  /** سعر الوحدة قبل الضريبة. */
  unitPrice: number;
  /** الكمية × سعر الوحدة. */
  net: number;
  vatPct: number;
  vat: number;
  total: number;
};

export type InvoiceTotals = { subtotal: number; vat: number; total: number };

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** بند بسعر قبل الضريبة: الكمية × السعر، ثم الضريبة فوقه. */
export function lineFromNet(description: string, quantity: number, unitPrice: number, vatPct: number): InvoiceLine {
  const net = round2(quantity * unitPrice);
  const vat = round2((net * vatPct) / 100);
  return { description, quantity, unitPrice: round2(unitPrice), net, vatPct, vat, total: round2(net + vat) };
}

/** بند من مبلغ مستلم يشمل الضريبة (دفعة): يُفصل الصافي عن الضريبة ويبقى الإجمالي كما استُلم. */
export function lineFromGross(description: string, gross: number, vatPct: number): InvoiceLine {
  const total = round2(gross);
  const net = round2(total / (1 + vatPct / 100));
  return { description, quantity: 1, unitPrice: net, net, vatPct, vat: round2(total - net), total };
}

export function invoiceTotals(lines: InvoiceLine[]): InvoiceTotals {
  const subtotal = round2(lines.reduce((s, l) => s + l.net, 0));
  const vat = round2(lines.reduce((s, l) => s + l.vat, 0));
  return { subtotal, vat, total: round2(subtotal + vat) };
}

/** INV-00012 / CN-00013: تسلسل واحد للفواتير والإشعارات. */
export function invoiceNumber(kind: InvoiceKind, sequence: number): string {
  return `${kind === "credit_note" ? "CN" : "INV"}-${String(sequence).padStart(5, "0")}`;
}

/**
 * اسم المستند: للمسجّل في الضريبة «فاتورة ضريبية» لمشترٍ له رقم ضريبي، و«مبسطة» لغيره.
 * غير المسجّل يصدر «فاتورة» بلا ضريبة ولا رمز.
 */
export function invoiceTitle(kind: InvoiceKind, taxable: boolean, buyerVatNumber: string): string {
  if (kind === "credit_note") return taxable ? "إشعار دائن ضريبي" : "إشعار دائن";
  if (!taxable) return "فاتورة";
  return buyerVatNumber ? "فاتورة ضريبية" : "فاتورة ضريبية مبسطة";
}

/** وصف بند الفاتورة أو سند القبض لدفعة: «دفعة مقدمة — مشروع متجر الورد (القسط الثاني)». */
export function paymentDescription(p: {
  kind: string;
  projectName: string | null;
  subscriptionLabel: string | null;
  installmentTitle?: string | null;
  notes?: string | null;
}): string {
  const kind = PAYMENT_KINDS[p.kind as PaymentKind] ?? "دفعة";
  if (p.projectName) return `${kind} — مشروع ${p.projectName}${p.installmentTitle ? ` (${p.installmentTitle})` : ""}`;
  if (p.subscriptionLabel) return `اشتراك: ${p.subscriptionLabel}`;
  const note = p.notes?.trim();
  return note ? `${kind} — ${note.slice(0, 120)}` : kind;
}

/** ربع السنة الذي يقع فيه اليوم: فترة الإقرار الضريبي للمنشآت الصغيرة. to غير شامل. */
export function quarterOf(day: string): { from: string; to: string; label: string } {
  const year = Number(day.slice(0, 4));
  const q = Math.floor((Number(day.slice(5, 7)) - 1) / 3);
  const start = q * 3 + 1;
  const pad = (m: number) => String(m).padStart(2, "0");
  return {
    from: `${year}-${pad(start)}-01`,
    to: q === 3 ? `${year + 1}-01-01` : `${year}-${pad(start + 3)}-01`,
    label: `الربع ${["الأول", "الثاني", "الثالث", "الرابع"][q]} ${year}`,
  };
}
