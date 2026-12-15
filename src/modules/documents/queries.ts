import { and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { clients, installments, invoices, partners, payments, projects, services, subscriptions, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getSettings } from "../core/queries";
import { activeInvoicesFor } from "./guard";
import { invoiceNumber } from "./invoice";
import { isSaudiVatNumber } from "./zatca";

/** هل الإعدادات جاهزة للفوترة؟ المسجّل في الضريبة يحتاج رقمه الضريبي قبل أول فاتورة. */
export async function billingSetup() {
  const s = await getSettings();
  const taxable = s.vatEnabled;
  const missing: string[] = [];
  if (taxable && !isSaudiVatNumber(s.vatNumber)) missing.push("الرقم الضريبي");
  if (taxable && !s.companyAddress.trim()) missing.push("عنوان الشركة");
  return { taxable, vatPct: taxable ? s.vatPct : 0, ready: missing.length === 0, missing, settings: s };
}

/** سند القبض: الدفعة بكل ما يُطبع فيه. */
export async function getReceipt(paymentId: string) {
  await requireUser();
  const db = await getDb();
  const projectClient = alias(clients, "project_client");
  const [row] = await db
    .select({
      id: payments.id,
      receiptNo: payments.receiptNo,
      date: payments.date,
      amount: payments.amount,
      kind: payments.kind,
      method: payments.method,
      notes: payments.notes,
      projectId: payments.projectId,
      projectName: projects.name,
      installmentTitle: installments.title,
      subscriptionLabel: sql<string | null>`coalesce(${services.name}, nullif(${subscriptions.plan}, ''))`,
      clientId: sql<string | null>`coalesce(${payments.clientId}, ${projects.clientId})`,
      clientName: sql<string | null>`coalesce(${clients.name}, ${projectClient.name})`,
      clientVat: sql<string | null>`coalesce(${clients.vatNumber}, ${projectClient.vatNumber})`,
      clientAddress: sql<string | null>`coalesce(${clients.address}, ${projectClient.address})`,
      receivedByName: partners.name,
      createdByName: users.name,
    })
    .from(payments)
    .leftJoin(projects, eq(payments.projectId, projects.id))
    .leftJoin(clients, eq(payments.clientId, clients.id))
    .leftJoin(projectClient, eq(projects.clientId, projectClient.id))
    .leftJoin(installments, eq(payments.installmentId, installments.id))
    .leftJoin(subscriptions, eq(payments.subscriptionId, subscriptions.id))
    .leftJoin(services, eq(subscriptions.serviceId, services.id))
    .leftJoin(partners, eq(payments.receivedBy, partners.id))
    .leftJoin(users, eq(payments.createdBy, users.id))
    .where(eq(payments.id, paymentId))
    .limit(1);
  if (!row) return null;
  const invoice = (await activeInvoicesFor(db, [paymentId])).get(paymentId) ?? null;
  return { ...row, invoice };
}

export type Receipt = NonNullable<Awaited<ReturnType<typeof getReceipt>>>;

/** الفواتير السارية لقائمة دفعات (لأزرار صفحة الإيرادات). */
export async function invoicesForPayments(paymentIds: string[]) {
  await requireUser();
  return activeInvoicesFor(await getDb(), paymentIds);
}

export async function listInvoices(limit = 300) {
  await requireUser();
  const db = await getDb();
  const credit = alias(invoices, "credit_note");
  const original = alias(invoices, "original");
  const rows = await db
    .select({
      id: invoices.id,
      sequence: invoices.sequence,
      kind: invoices.kind,
      issuedAt: invoices.issuedAt,
      supplyDate: invoices.supplyDate,
      taxable: invoices.taxable,
      buyer: invoices.buyer,
      description: sql<string>`${invoices.lines}->0->>'description'`,
      subtotal: invoices.subtotal,
      vatTotal: invoices.vatTotal,
      total: invoices.total,
      paymentId: invoices.paymentId,
      clientId: invoices.clientId,
      creditNoteId: credit.id,
      creditNoteSequence: credit.sequence,
      refSequence: original.sequence,
    })
    .from(invoices)
    .leftJoin(credit, eq(credit.refInvoiceId, invoices.id))
    .leftJoin(original, eq(invoices.refInvoiceId, original.id))
    .orderBy(desc(invoices.sequence))
    .limit(limit);
  return rows.map((r) => ({
    ...r,
    number: invoiceNumber(r.kind, r.sequence),
    creditNoteNumber: r.creditNoteSequence ? invoiceNumber("credit_note", r.creditNoteSequence) : null,
    refNumber: r.refSequence ? invoiceNumber("invoice", r.refSequence) : null,
  }));
}

export type InvoiceListRow = Awaited<ReturnType<typeof listInvoices>>[number];

/** مجاميع الفواتير السارية في فترة: للإقرار الضريبي. الإشعار الدائن يُطرح في فترته. */
export async function vatSummary(from: string, to: string) {
  await requireUser();
  const db = await getDb();
  const [row] = await db
    .select({
      sales: sql<number>`coalesce(sum(case when ${invoices.kind} = 'credit_note' then -${invoices.subtotal} else ${invoices.subtotal} end), 0)::float8`,
      vat: sql<number>`coalesce(sum(case when ${invoices.kind} = 'credit_note' then -${invoices.vatTotal} else ${invoices.vatTotal} end), 0)::float8`,
      count: sql<number>`count(*)::int`,
    })
    .from(invoices)
    .where(and(sql`${invoices.supplyDate} >= ${from}`, sql`${invoices.supplyDate} < ${to}`));
  return row;
}

export async function getInvoice(id: string) {
  await requireUser();
  const db = await getDb();
  const [row] = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
  if (!row) return null;
  const [creditNote] = await db.select({ id: invoices.id, sequence: invoices.sequence, issuedAt: invoices.issuedAt, reason: invoices.reason }).from(invoices).where(eq(invoices.refInvoiceId, id)).limit(1);
  const [original] = row.refInvoiceId
    ? await db.select({ id: invoices.id, sequence: invoices.sequence, issuedAt: invoices.issuedAt }).from(invoices).where(eq(invoices.id, row.refInvoiceId)).limit(1)
    : [];
  const [issuer] = row.createdBy ? await db.select({ name: users.name }).from(users).where(eq(users.id, row.createdBy)).limit(1) : [];
  return {
    invoice: row,
    number: invoiceNumber(row.kind, row.sequence),
    creditNote: creditNote ? { ...creditNote, number: invoiceNumber("credit_note", creditNote.sequence) } : null,
    original: original ? { ...original, number: invoiceNumber("invoice", original.sequence) } : null,
    issuedBy: issuer?.name ?? null,
  };
}
