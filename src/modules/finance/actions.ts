"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, isNull, lt, lte, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { attachments, contributions, expenseCategories, expenses, installments, operatingCosts, payments, projects, transfers } from "@/db/schema";
import { requireAdmin, requireUser } from "@/lib/auth";
import { addDays, todayISO } from "@/lib/format";
import {
  fail,
  formObject,
  invalid,
  parseNumber,
  zCheckbox,
  zChoice,
  zDate,
  zId,
  zNumber,
  zOptionalId,
  zRequiredText,
  zText,
  type ActionResult,
} from "@/lib/validation";
import { AiError, aiEnabled } from "../ai/client";
import { extractReceipt } from "../ai/receipt";
import { actorOf, audit, sar } from "../core/audit";
import { getSettings } from "../core/queries";
import { invoicedPaymentBlock } from "../documents/guard";
import { syncExpenseApproval } from "../governance/gate";
import { CONTRIBUTION_KIND_KEYS, CURRENCY_KEYS, CYCLE_KEYS, METHOD_KEYS, PAYMENT_KIND_KEYS } from "./constants";
import { matchTransactions, type Existing, type Match, type StatementTx } from "./statement";

/** كل الصفحات تعرض أرقاماً مشتقة من الحركات، فنُبطل الكاش كاملاً بعد أي تعديل. */
const refresh = () => revalidatePath("/", "layout");

// ───────────────────────── المصروفات ─────────────────────────

/** رقم موجب اختياري: الفارغ يصبح null. */
const zOptionalPositive = (label: string) =>
  z.preprocess(
    (v) => (v == null || (typeof v === "string" && v.trim() === "") ? null : parseNumber(v)),
    z.number({ error: `${label}: أدخل رقماً صحيحاً` }).gt(0, `${label}: يجب أن يكون أكبر من صفر`).nullable(),
  );

const expenseSchema = z.object({
  date: zDate(),
  amount: zNumber("المبلغ بالريال", { positive: true }),
  currency: z.preprocess((v) => (v == null || v === "" ? "SAR" : v), zChoice(CURRENCY_KEYS, "العملة")),
  originalAmount: zOptionalPositive("المبلغ بالعملة الأصلية"),
  fxRate: zOptionalPositive("سعر الصرف"),
  description: zRequiredText("الوصف", 200),
  categoryId: zOptionalId,
  vendor: zText(120),
  projectId: zOptionalId,
  paidBy: zOptionalId,
  method: zChoice(METHOD_KEYS, "طريقة الدفع"),
  notes: zText(1000),
});

export async function saveExpense(id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = expenseSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const data = parsed.data;
  if (data.currency === "SAR") {
    data.originalAmount = null;
    data.fxRate = null;
  } else if (data.originalAmount == null) {
    return { ok: false, message: "اكتب المبلغ بعملة الفاتورة.", fieldErrors: { originalAmount: "حقل مطلوب" } };
  } else if (data.fxRate == null) {
    data.fxRate = Math.round((data.amount / data.originalAmount) * 1e6) / 1e6;
  }
  const attachmentId = zOptionalId.safeParse(formData.get("attachmentId")).data ?? null;
  const db = await getDb();
  let expenseId = id;
  if (id) await db.update(expenses).set(data).where(eq(expenses.id, id));
  else [{ id: expenseId }] = await db.insert(expenses).values({ ...data, createdBy: user.id }).returning({ id: expenses.id });
  if (attachmentId && expenseId) {
    // يُربط المرفق المرفوع للتو فقط، لا مرفق مصروف آخر.
    await db
      .update(attachments)
      .set({ expenseId })
      .where(and(eq(attachments.id, attachmentId), or(isNull(attachments.expenseId), eq(attachments.expenseId, expenseId))));
  }
  // مصروف كبير يُسجَّل ويُرسل للشريك الآخر ليراجعه.
  const { expenseApprovalThreshold } = await getSettings();
  const approval = expenseId ? await syncExpenseApproval(db, { id: expenseId, amount: data.amount, description: data.description }, expenseApprovalThreshold, user.id) : null;
  await audit(actorOf(user), {
    action: id ? "update" : "create",
    entity: "expense",
    entityId: expenseId,
    summary: `${id ? "عدّل" : "سجّل"} مصروف «${data.description}»${data.currency !== "SAR" ? ` (${data.originalAmount} ${data.currency})` : ""}${attachmentId ? " مع إيصاله" : ""}`,
    amount: data.amount,
  });
  refresh();
  if (approval === "pending") return { ok: true, message: `سُجّل المصروف، وأُرسل لشريكك ليراجعه لأنه ${sar(expenseApprovalThreshold)} أو أكثر.` };
  return { ok: true };
}

// ───────────────────────── الإيصالات ─────────────────────────

const RECEIPT_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]);
const RECEIPT_MAX_BYTES = 4.5 * 1024 * 1024;

export type ReceiptExtracted = {
  amount: number | null;
  date: string | null;
  vendor: string | null;
  description: string;
  categoryId: string | null;
  currency: string | null;
  note: string | null;
};

export type ReceiptUploadResult =
  | { ok: true; attachmentId: string; extracted: ReceiptExtracted | null; aiMessage?: string }
  | { ok: false; message: string };

/** يحفظ صورة الإيصال، ويقرؤها بالذكاء الاصطناعي إن كان مفعّلاً ليقترح حقول المصروف. */
export async function uploadReceipt(formData: FormData): Promise<ReceiptUploadResult> {
  const user = await requireUser();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "اختر صورة الإيصال أو ملف PDF." };
  if (!RECEIPT_TYPES.has(file.type)) return { ok: false, message: "الصيغة غير مدعومة. استخدم صورة JPG أو PNG أو ملف PDF." };
  if (file.size > RECEIPT_MAX_BYTES) return { ok: false, message: "الملف أكبر من 4.5 ميجابايت." };

  const db = await getDb();
  const data = Buffer.from(await file.arrayBuffer());
  // مرفقات رُفعت ولم يُحفظ مصروفها خلال يوم تُحذف.
  await db.delete(attachments).where(and(isNull(attachments.expenseId), lt(attachments.createdAt, new Date(Date.now() - 86_400_000))));
  const [row] = await db
    .insert(attachments)
    .values({ fileName: file.name.slice(0, 200), mimeType: file.type, size: file.size, data, createdBy: user.id })
    .returning({ id: attachments.id });

  if (!aiEnabled()) return { ok: true, attachmentId: row.id, extracted: null };
  try {
    const categories = await db.select({ id: expenseCategories.id, name: expenseCategories.name }).from(expenseCategories);
    const r = await extractReceipt({ data: data.toString("base64"), mediaType: file.type }, categories.map((c) => c.name));
    if (!r.is_receipt) return { ok: true, attachmentId: row.id, extracted: null, aiMessage: "لا تبدو الصورة إيصالاً. حُفظت مرفقاً، وأكمل الحقول بنفسك." };
    const today = todayISO();
    return {
      ok: true,
      attachmentId: row.id,
      extracted: {
        amount: r.total != null && r.total > 0 ? Math.round(r.total * 100) / 100 : null,
        date: r.date && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.date <= today ? r.date : null,
        vendor: r.vendor?.trim() || null,
        description: r.description.trim(),
        categoryId: categories.find((c) => c.name === r.category)?.id ?? null,
        currency: r.currency?.trim().toUpperCase() || null,
        note: r.note?.trim() || null,
      },
    };
  } catch (error) {
    const message = error instanceof AiError ? error.message : "تعذّرت قراءة الإيصال آلياً.";
    return { ok: true, attachmentId: row.id, extracted: null, aiMessage: `${message} حُفظ الإيصال مرفقاً، وأكمل الحقول بنفسك.` };
  }
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [row] = await db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
  if (!row) return fail("المصروف غير موجود.");
  // الإيصالات تُفصل ولا تُحذف، فيعيدها التراجع. تصفير تاريخها يمنح التراجع يوماً كاملاً قبل أن ينظّفها رفعٌ لاحق.
  const files = await db
    .update(attachments)
    .set({ expenseId: null, createdAt: new Date() })
    .where(eq(attachments.expenseId, id))
    .returning({ id: attachments.id });
  await db.delete(expenses).where(eq(expenses.id, id));
  const undoId = await audit(actorOf(user), {
    action: "delete",
    entity: "expense",
    entityId: id,
    summary: `حذف مصروف «${row.description}»`,
    amount: row.amount,
    snapshot: { row, attachmentIds: files.map((f) => f.id) },
  });
  refresh();
  return { ok: true, message: `حُذف «${row.description}»`, undoId: undoId ?? undefined };
}

// ───────────────────────── التكاليف المتكررة ─────────────────────────

const operatingCostSchema = z.object({
  name: zRequiredText("البند", 120),
  categoryId: zOptionalId,
  amount: zNumber("المبلغ", { positive: true }),
  cycle: zChoice(CYCLE_KEYS, "الدورة"),
  active: zCheckbox,
  notes: zText(500),
});

export async function saveOperatingCost(id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = operatingCostSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  if (id) await db.update(operatingCosts).set(parsed.data).where(eq(operatingCosts.id, id));
  else await db.insert(operatingCosts).values(parsed.data);
  await audit(actorOf(user), { action: id ? "update" : "create", entity: "operating_cost", entityId: id, summary: `${id ? "عدّل" : "أضاف"} البند المتكرر «${parsed.data.name}»`, amount: parsed.data.amount });
  refresh();
  return { ok: true };
}

export async function deleteOperatingCost(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [row] = await db.delete(operatingCosts).where(eq(operatingCosts.id, id)).returning();
  if (row) await audit(actorOf(user), { action: "delete", entity: "operating_cost", entityId: id, summary: `حذف البند المتكرر «${row.name}»`, amount: row.amount });
  refresh();
  return { ok: true };
}

/** يسجّل دفعة هذه الدورة من بند متكرر كمصروف بتاريخ اليوم، بضغطة واحدة. */
export async function recordOperatingCost(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [cost] = await db.select().from(operatingCosts).where(eq(operatingCosts.id, id)).limit(1);
  if (!cost) return fail("البند غير موجود.");
  await db.insert(expenses).values({
    date: todayISO(),
    amount: cost.amount,
    description: cost.name,
    categoryId: cost.categoryId,
    paidBy: user.partnerId,
    operatingCostId: cost.id,
    createdBy: user.id,
  });
  await audit(actorOf(user), { action: "create", entity: "expense", summary: `سجّل دفعة البند المتكرر «${cost.name}»`, amount: cost.amount });
  refresh();
  return { ok: true };
}

// ───────────────────────── الإيرادات ─────────────────────────

const paymentSchema = z.object({
  date: zDate(),
  amount: zNumber("المبلغ", { positive: true }),
  projectId: zOptionalId,
  clientId: zOptionalId,
  kind: zChoice(PAYMENT_KIND_KEYS, "نوع الدفعة"),
  installmentId: zOptionalId,
  receivedBy: zOptionalId,
  method: zChoice(METHOD_KEYS, "طريقة الدفع"),
  notes: zText(1000),
});

export async function savePayment(id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = paymentSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  const data = { ...parsed.data };
  if (data.installmentId) {
    // القسط يحدد المشروع؛ ولا يُقبل قسط من مشروع آخر.
    const [inst] = await db.select({ projectId: installments.projectId }).from(installments).where(eq(installments.id, data.installmentId)).limit(1);
    if (!inst || (data.projectId && data.projectId !== inst.projectId)) data.installmentId = null;
    else data.projectId = inst.projectId;
  }
  if (data.projectId) {
    // عميل الدفعة يتبع عميل المشروع دائماً.
    const [project] = await db.select({ clientId: projects.clientId }).from(projects).where(eq(projects.id, data.projectId)).limit(1);
    if (!project) return fail("المشروع غير موجود.");
    data.clientId = project.clientId;
  }
  if (id) {
    // ما طُبع في فاتورة سارية لا يتغيّر من تحتها.
    const [old] = await db.select({ amount: payments.amount, date: payments.date, clientId: payments.clientId, projectId: payments.projectId }).from(payments).where(eq(payments.id, id)).limit(1);
    if (!old) return fail("الدفعة غير موجودة.");
    const changed = old.amount !== data.amount || old.date !== data.date || (old.clientId ?? null) !== (data.clientId ?? null) || (old.projectId ?? null) !== (data.projectId ?? null);
    const block = changed ? await invoicedPaymentBlock(db, id, "edit") : null;
    if (block) return fail(block);
  }
  let paymentId = id;
  if (id) await db.update(payments).set(data).where(eq(payments.id, id));
  else [{ id: paymentId }] = await db.insert(payments).values({ ...data, createdBy: user.id }).returning({ id: payments.id });
  await audit(actorOf(user), { action: id ? "update" : "create", entity: "payment", entityId: paymentId, summary: `${id ? "عدّل" : "سجّل"} دفعة مستلمة`, amount: data.amount });
  refresh();
  return { ok: true };
}

export async function deletePayment(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const block = await invoicedPaymentBlock(db, id, "delete");
  if (block) return fail(block);
  const [row] = await db.delete(payments).where(eq(payments.id, id)).returning();
  if (!row) return fail("الدفعة غير موجودة.");
  const undoId = await audit(actorOf(user), { action: "delete", entity: "payment", entityId: id, summary: `حذف دفعة مستلمة بتاريخ ${row.date}`, amount: row.amount, snapshot: { row } });
  refresh();
  return { ok: true, message: `حُذفت دفعة ${sar(row.amount)}`, undoId: undoId ?? undefined };
}

// ───────────────────────── تحويلات التسوية ─────────────────────────

const transferSchema = z
  .object({
    date: zDate(),
    amount: zNumber("المبلغ", { positive: true }),
    fromPartnerId: zOptionalId,
    toPartnerId: zOptionalId,
    notes: zText(500),
  })
  .refine((v) => v.fromPartnerId !== v.toPartnerId, { message: "اختر طرفين مختلفين.", path: ["toPartnerId"] });

export async function saveTransfer(formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = transferSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  const [row] = await db.insert(transfers).values(parsed.data).returning({ id: transfers.id });
  await audit(actorOf(user), { action: "create", entity: "transfer", entityId: row.id, summary: "سجّل تحويل تسوية", amount: parsed.data.amount });
  refresh();
  return { ok: true };
}

export async function deleteTransfer(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [row] = await db.delete(transfers).where(eq(transfers.id, id)).returning();
  if (!row) return fail("التحويل غير موجود.");
  const undoId = await audit(actorOf(user), { action: "delete", entity: "transfer", entityId: id, summary: "حذف تحويل تسوية", amount: row.amount, snapshot: { row } });
  refresh();
  return { ok: true, message: `حُذف تحويل ${sar(row.amount)}`, undoId: undoId ?? undefined };
}

// ───────────────────────── مساهمات المؤسسين ─────────────────────────

const contributionSchema = z.object({
  partnerId: zId("الشريك"),
  kind: zChoice(CONTRIBUTION_KIND_KEYS, "النوع"),
  title: zRequiredText("الوصف", 160),
  value: zNumber("القيمة", { positive: true }),
  date: zDate(),
  notes: zText(1000),
});

/** المساهمات تمس النسب، فتعديلها للمدير فقط. */
export async function saveContribution(id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireAdmin();
  const parsed = contributionSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  if (id) await db.update(contributions).set(parsed.data).where(eq(contributions.id, id));
  else await db.insert(contributions).values({ ...parsed.data, createdBy: user.id });
  await audit(actorOf(user), { action: id ? "update" : "create", entity: "contribution", entityId: id, summary: `${id ? "عدّل" : "سجّل"} مساهمة «${parsed.data.title}»`, amount: parsed.data.value });
  refresh();
  return { ok: true };
}

export async function deleteContribution(id: string): Promise<ActionResult> {
  const user = await requireAdmin();
  const db = await getDb();
  const [row] = await db.delete(contributions).where(eq(contributions.id, id)).returning();
  if (row) await audit(actorOf(user), { action: "delete", entity: "contribution", entityId: id, summary: `حذف مساهمة «${row.title}»`, amount: row.value });
  refresh();
  return { ok: true };
}

// ───────────────────────── كشف البنك ─────────────────────────

const MAX_STATEMENT_ROWS = 1000;

const txSchema = z.object({
  line: z.number().int().min(0),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  description: z.string().max(400),
  amount: z.number().positive().max(100_000_000),
  direction: z.enum(["out", "in"]),
});

/** ما سُجّل في النظام حول تواريخ الكشف، بالصيغة التي تطابق بها الحركات. */
async function existingAround(txs: StatementTx[]): Promise<Existing[]> {
  if (!txs.length) return [];
  const dates = txs.map((t) => t.date).sort();
  const from = addDays(dates[0], -3);
  const to = addDays(dates.at(-1)!, 3);
  const db = await getDb();
  const [ex, pay] = await Promise.all([
    db
      .select({ id: expenses.id, date: expenses.date, amount: expenses.amount, label: expenses.description })
      .from(expenses)
      .where(and(gte(expenses.date, from), lte(expenses.date, to))),
    db
      .select({ id: payments.id, date: payments.date, amount: payments.amount, notes: payments.notes, project: projects.name })
      .from(payments)
      .leftJoin(projects, eq(payments.projectId, projects.id))
      .where(and(gte(payments.date, from), lte(payments.date, to))),
  ]);
  return [
    ...ex.map((e) => ({ ...e, direction: "out" as const })),
    ...pay.map((p) => ({ id: p.id, date: p.date, amount: p.amount, direction: "in" as const, label: p.project ?? (p.notes || "إيراد عام") })),
  ];
}

/** يطابق حركات الكشف بما سُجّل مسبقاً (المبلغ نفسه خلال ثلاثة أيام). */
export async function matchStatement(input: StatementTx[]): Promise<{ ok: true; matches: (Match & { line: number })[] } | { ok: false; message: string }> {
  await requireUser();
  const parsed = z.array(txSchema).max(MAX_STATEMENT_ROWS, `الكشف أطول من ${MAX_STATEMENT_ROWS} حركة؛ قسّمه على فترات.`).safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "بيانات الكشف غير صالحة." };
  const matches = matchTransactions(parsed.data, await existingAround(parsed.data));
  return { ok: true, matches: [...matches].map(([line, m]) => ({ line, ...m })) };
}

const importSchema = z
  .array(
    txSchema.extend({
      categoryId: zOptionalId,
      projectId: zOptionalId,
      method: zChoice(METHOD_KEYS, "طريقة الدفع"),
      raw: z.string().max(400),
    }),
  )
  .min(1, "اختر حركة واحدة على الأقل.")
  .max(MAX_STATEMENT_ROWS);

/** يسجّل الحركات المختارة: الخارجة مصروفات من الخزينة، والداخلة إيرادات للخزينة. يتخطى ما طابق سجلاً قائماً. */
export async function importStatement(input: z.input<typeof importSchema>): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "بيانات الكشف غير صالحة.");
  // إعادة المطابقة على الخادم تمنع التكرار عند الضغط مرتين أو الاستيراد من تبويبين.
  const already = matchTransactions(parsed.data, await existingAround(parsed.data));
  const fresh = parsed.data.filter((t) => !already.has(t.line));
  if (!fresh.length) return fail("كل الحركات المختارة مسجّلة مسبقاً.");

  const out = fresh.filter((t) => t.direction === "out");
  const incoming = fresh.filter((t) => t.direction === "in");
  const note = (raw: string) => `من كشف البنك: ${raw}`.slice(0, 1000);
  const db = await getDb();
  const { expenseApprovalThreshold } = await getSettings();
  let flagged = 0;
  await db.transaction(async (tx) => {
    if (out.length) {
      const rows = await tx.insert(expenses).values(
        out.map((t) => ({
          date: t.date,
          amount: t.amount,
          description: t.description.slice(0, 200) || "مصروف من كشف البنك",
          categoryId: t.categoryId,
          projectId: t.projectId,
          paidBy: null,
          method: t.method,
          notes: note(t.raw),
          createdBy: user.id,
        })),
      ).returning({ id: expenses.id, amount: expenses.amount, description: expenses.description });
      for (const row of rows) if ((await syncExpenseApproval(tx, row, expenseApprovalThreshold, user.id)) === "pending") flagged++;
    }
    if (incoming.length) {
      await tx.insert(payments).values(
        incoming.map((t) => ({ date: t.date, amount: t.amount, projectId: t.projectId, kind: "other", receivedBy: null, method: "transfer", notes: note(t.raw), createdBy: user.id })),
      );
    }
  });
  const total = out.reduce((s, t) => s + t.amount, 0);
  const parts = [out.length ? `${out.length} مصروف` : "", incoming.length ? `${incoming.length} دفعة واردة` : ""].filter(Boolean).join(" و");
  await audit(actorOf(user), { action: "create", entity: "expense", summary: `استورد ${parts} من كشف البنك`, amount: total || null });
  refresh();
  const skipped = parsed.data.length - fresh.length;
  return {
    ok: true,
    message: `سُجّل ${parts}.${skipped ? ` وتُخطّيت ${skipped} مسجّلة مسبقاً.` : ""}${flagged ? ` ${flagged} منها فوق حد الموافقة وأُرسلت لشريكك.` : ""}`,
  };
}
