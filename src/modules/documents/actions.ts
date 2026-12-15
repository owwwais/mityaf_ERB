"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB } from "@/db";
import { clients, invoices, projects } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import { fail, formObject, invalid, zDate, zNumber, zOptionalId, zRequiredText, zText, zVatNumber, type ActionResult } from "@/lib/validation";
import { actorOf, audit } from "../core/audit";
import { invoiceNumber, invoiceTotals, lineFromGross, lineFromNet, type InvoiceKind, type InvoiceLine } from "./invoice";
import { billingSetup, getReceipt } from "./queries";
import type { InvoiceParty } from "./schema";
import { zatcaQrPayload } from "./zatca";

const refresh = () => revalidatePath("/", "layout");

/** هل الخطأ (أو سببه) خرق قيد فريد بعينه؟ يختلف شكل الخطأ بين PGlite وpostgres-js. */
function violates(error: unknown, constraint: string): boolean {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const msg = String((e as { message?: unknown }).message ?? "");
    const name = String((e as { constraint?: unknown; constraint_name?: unknown }).constraint ?? (e as { constraint_name?: unknown }).constraint_name ?? "");
    if (name === constraint || msg.includes(`"${constraint}"`)) return true;
  }
  return false;
}

type IssueInput = {
  kind: InvoiceKind;
  supplyDate: string;
  taxable: boolean;
  seller: InvoiceParty;
  buyer: InvoiceParty;
  lines: InvoiceLine[];
  paymentId?: string | null;
  projectId?: string | null;
  clientId?: string | null;
  refInvoiceId?: string | null;
  reason?: string;
  createdBy: string;
};

/**
 * يصدر المستند برقم تالٍ في التسلسل. الرقم يُحسب داخل جملة الإدراج نفسها، وقيد التفرّد يمنع تكراره
 * إن أصدر الشريكان في اللحظة نفسها، فنعيد المحاولة.
 */
async function issue(db: DB, input: IssueInput): Promise<{ id: string; sequence: number }> {
  const totals = invoiceTotals(input.lines);
  const issuedAt = new Date();
  issuedAt.setMilliseconds(0);
  const qr = input.taxable
    ? zatcaQrPayload({ sellerName: input.seller.name, vatNumber: input.seller.vatNumber, issuedAt, total: totals.total, vatTotal: totals.vat })
    : "";
  for (let attempt = 0; ; attempt++) {
    try {
      const [row] = await db
        .insert(invoices)
        .values({
          ...input,
          reason: input.reason ?? "",
          sequence: sql`(select coalesce(max(${invoices.sequence}), 0) + 1 from ${invoices})`,
          issuedAt,
          subtotal: totals.subtotal,
          vatTotal: totals.vat,
          total: totals.total,
          qr,
        })
        .returning({ id: invoices.id, sequence: invoices.sequence });
      return row;
    } catch (error) {
      if (attempt >= 3 || !violates(error, "invoices_sequence_unique")) throw error;
    }
  }
}

const sellerOf = (s: Awaited<ReturnType<typeof billingSetup>>): InvoiceParty => ({
  name: s.settings.companyName,
  vatNumber: s.taxable ? s.settings.vatNumber : "",
  crNumber: s.settings.crNumber,
  address: s.settings.companyAddress,
});

const buyerFields = {
  buyerName: zText(160),
  buyerVatNumber: zVatNumber,
  buyerAddress: zText(300),
};

/** المنشأة المسجّلة تحتاج عنوانها في الفاتورة الضريبية الكاملة. */
function buyerProblem(taxable: boolean, vatNumber: string, address: string): ActionResult | null {
  if (taxable && vatNumber && !address.trim()) {
    return { ok: false, message: "الفاتورة الضريبية لمنشأة مسجّلة تحتاج عنوانها.", fieldErrors: { buyerAddress: "أدخل عنوان المشتري." } };
  }
  return null;
}

/** يحفظ الرقم الضريبي والعنوان في سجل العميل إن كانا فارغين، لتمتلئ فواتيره القادمة. */
async function rememberBuyer(db: DB, clientId: string | null, vatNumber: string, address: string) {
  if (!clientId || (!vatNumber && !address.trim())) return;
  const [client] = await db.select({ vatNumber: clients.vatNumber, address: clients.address }).from(clients).where(eq(clients.id, clientId)).limit(1);
  if (!client) return;
  const patch: { vatNumber?: string; address?: string } = {};
  if (vatNumber && !client.vatNumber) patch.vatNumber = vatNumber;
  if (address.trim() && !client.address) patch.address = address.trim();
  if (Object.keys(patch).length) await db.update(clients).set(patch).where(eq(clients.id, clientId));
}

const fromPaymentSchema = z.object({ description: zRequiredText("وصف البند", 300), ...buyerFields });

/** فاتورة لدفعة مستلمة: المبلغ المستلم يشمل الضريبة، فيُفصل صافيه عن ضريبته. */
export async function issuePaymentInvoice(paymentId: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = fromPaymentSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const setup = await billingSetup();
  if (!setup.ready) return fail(`أكمل بيانات الفوترة في الإعدادات أولاً: ${setup.missing.join("، ")}.`);
  const payment = await getReceipt(paymentId);
  if (!payment) return fail("الدفعة غير موجودة.");
  if (payment.invoice) return fail(`صدرت لهذه الدفعة فاتورة (${payment.invoice.number}).`);
  const { description, buyerName, buyerVatNumber, buyerAddress } = parsed.data;
  const problem = buyerProblem(setup.taxable, buyerVatNumber, buyerAddress);
  if (problem) return problem;

  const db = await getDb();
  const row = await issue(db, {
    kind: "invoice",
    supplyDate: payment.date,
    taxable: setup.taxable,
    seller: sellerOf(setup),
    buyer: { name: buyerName.trim() || payment.clientName || "عميل نقدي", vatNumber: buyerVatNumber, crNumber: "", address: buyerAddress.trim() },
    lines: [lineFromGross(description, payment.amount, setup.vatPct)],
    paymentId,
    projectId: payment.projectId,
    clientId: payment.clientId,
    createdBy: user.id,
  });
  await rememberBuyer(db, payment.clientId, buyerVatNumber, buyerAddress);
  const number = invoiceNumber("invoice", row.sequence);
  await audit(actorOf(user), { action: "create", entity: "invoice", entityId: row.id, summary: `أصدر الفاتورة ${number} لدفعة مستلمة`, amount: payment.amount });
  refresh();
  return { ok: true, id: row.id, message: `صدرت الفاتورة ${number}` };
}

const manualSchema = z
  .object({
    clientId: zOptionalId,
    projectId: zOptionalId,
    supplyDate: zDate("تاريخ التوريد"),
    description: zRequiredText("وصف البند", 300),
    quantity: zNumber("الكمية", { positive: true, max: 100_000 }),
    unitPrice: zNumber("سعر الوحدة", { positive: true }),
    ...buyerFields,
  })
  .refine((v) => v.clientId || v.projectId || v.buyerName.trim(), { message: "اختر العميل أو اكتب اسم المشتري.", path: ["buyerName"] });

/** فاتورة مستقلة عن دفعة: لمبلغ مستحق قبل تحصيله، أو لخدمة بلا مشروع. السعر قبل الضريبة. */
export async function issueManualInvoice(formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = manualSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const v = parsed.data;
  if (v.supplyDate > todayISO()) return { ok: false, message: "تاريخ التوريد في المستقبل.", fieldErrors: { supplyDate: "أصدر الفاتورة يوم التوريد أو بعده." } };
  const setup = await billingSetup();
  if (!setup.ready) return fail(`أكمل بيانات الفوترة في الإعدادات أولاً: ${setup.missing.join("، ")}.`);
  const problem = buyerProblem(setup.taxable, v.buyerVatNumber, v.buyerAddress);
  if (problem) return problem;

  const db = await getDb();
  let clientId = v.clientId;
  if (v.projectId) {
    const [project] = await db.select({ clientId: projects.clientId }).from(projects).where(eq(projects.id, v.projectId)).limit(1);
    if (!project) return fail("المشروع غير موجود.");
    clientId = project.clientId ?? clientId;
  }
  const [client] = clientId ? await db.select({ name: clients.name, vatNumber: clients.vatNumber, address: clients.address }).from(clients).where(eq(clients.id, clientId)).limit(1) : [];
  const buyerName = v.buyerName.trim() || client?.name;
  if (!buyerName) return { ok: false, message: "اكتب اسم المشتري.", fieldErrors: { buyerName: "اسم المشتري مطلوب." } };

  const row = await issue(db, {
    kind: "invoice",
    supplyDate: v.supplyDate,
    taxable: setup.taxable,
    seller: sellerOf(setup),
    buyer: { name: buyerName, vatNumber: v.buyerVatNumber, crNumber: "", address: v.buyerAddress.trim() },
    lines: [lineFromNet(v.description, v.quantity, v.unitPrice, setup.vatPct)],
    projectId: v.projectId,
    clientId,
    createdBy: user.id,
  });
  await rememberBuyer(db, clientId, v.buyerVatNumber, v.buyerAddress);
  const number = invoiceNumber("invoice", row.sequence);
  await audit(actorOf(user), { action: "create", entity: "invoice", entityId: row.id, summary: `أصدر الفاتورة ${number}`, amount: invoiceTotals([lineFromNet("", v.quantity, v.unitPrice, setup.vatPct)]).total });
  refresh();
  return { ok: true, id: row.id, message: `صدرت الفاتورة ${number}` };
}

const creditSchema = z.object({ reason: zRequiredText("سبب الإلغاء", 300) });

/** يلغي فاتورة بإشعار دائن بكامل قيمتها. الفاتورة نفسها تبقى كما صدرت. */
export async function issueCreditNote(invoiceId: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = creditSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  const [original] = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
  if (!original || original.kind !== "invoice") return fail("الفاتورة غير موجودة.");
  const [existing] = await db.select({ sequence: invoices.sequence }).from(invoices).where(eq(invoices.refInvoiceId, invoiceId)).limit(1);
  if (existing) return fail(`أُلغيت هذه الفاتورة من قبل بالإشعار ${invoiceNumber("credit_note", existing.sequence)}.`);

  let row: { id: string; sequence: number };
  try {
    row = await issue(db, {
      kind: "credit_note",
      supplyDate: todayISO(),
      taxable: original.taxable,
      seller: original.seller,
      buyer: original.buyer,
      lines: original.lines,
      paymentId: original.paymentId,
      projectId: original.projectId,
      clientId: original.clientId,
      refInvoiceId: original.id,
      reason: parsed.data.reason,
      createdBy: user.id,
    });
  } catch (error) {
    if (violates(error, "invoices_ref_idx")) return fail("أُلغيت هذه الفاتورة للتو من شريكك.");
    throw error;
  }
  const number = invoiceNumber("credit_note", row.sequence);
  await audit(actorOf(user), {
    action: "create",
    entity: "invoice",
    entityId: row.id,
    summary: `ألغى الفاتورة ${invoiceNumber("invoice", original.sequence)} بالإشعار الدائن ${number}: ${parsed.data.reason}`,
    amount: original.total,
  });
  refresh();
  return { ok: true, id: row.id, message: `صدر الإشعار الدائن ${number}` };
}
