// وحدة خادم عادية (ليست "use server"): تستدعيها إجراءات الدفعات قبل تعديل دفعة أو حذفها.

import { and, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DB, Tx } from "@/db";
import { invoices } from "@/db/schema";
import { invoiceNumber } from "./invoice";

export type ActiveInvoice = { id: string; paymentId: string; number: string };

/** الفواتير السارية للدفعات: صادرة ولم يُلغها إشعار دائن. */
export async function activeInvoicesFor(db: DB | Tx, paymentIds: string[]): Promise<Map<string, ActiveInvoice>> {
  if (paymentIds.length === 0) return new Map();
  const credit = alias(invoices, "credit_note");
  const rows = await db
    .select({ id: invoices.id, paymentId: invoices.paymentId, sequence: invoices.sequence })
    .from(invoices)
    .leftJoin(credit, eq(credit.refInvoiceId, invoices.id))
    .where(and(inArray(invoices.paymentId, paymentIds), eq(invoices.kind, "invoice"), isNull(credit.id)));
  return new Map(rows.map((r) => [r.paymentId!, { id: r.id, paymentId: r.paymentId!, number: invoiceNumber("invoice", r.sequence) }]));
}

/** رسالة المنع حين تُمسّ دفعة لها فاتورة سارية، أو null. */
export async function invoicedPaymentBlock(db: DB | Tx, paymentId: string, change: "edit" | "delete"): Promise<string | null> {
  const invoice = (await activeInvoicesFor(db, [paymentId])).get(paymentId);
  if (!invoice) return null;
  return change === "delete"
    ? `لهذه الدفعة فاتورة صادرة (${invoice.number}) لا تُحذف. ألغِها بإشعار دائن من صفحة الفاتورة، ثم احذف الدفعة.`
    : `لهذه الدفعة فاتورة صادرة (${invoice.number})، فلا يتغيّر مبلغها أو تاريخها أو عميلها. ألغِ الفاتورة بإشعار دائن أولاً، ثم عدّل وأصدر فاتورة جديدة.`;
}
