"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { attachments, contributions, expenseCategories, expenses, installments, operatingCosts, payments, projects, transfers } from "@/db/schema";
import { requireAdmin, requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import {
  fail,
  formObject,
  invalid,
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
import { CONTRIBUTION_KIND_KEYS, CYCLE_KEYS, METHOD_KEYS, PAYMENT_KIND_KEYS } from "./constants";

/** كل الصفحات تعرض أرقاماً مشتقة من الحركات، فنُبطل الكاش كاملاً بعد أي تعديل. */
const refresh = () => revalidatePath("/", "layout");

// ───────────────────────── المصروفات ─────────────────────────

const expenseSchema = z.object({
  date: zDate(),
  amount: zNumber("المبلغ", { positive: true }),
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
  const attachmentId = zOptionalId.safeParse(formData.get("attachmentId")).data ?? null;
  const db = await getDb();
  let expenseId = id;
  if (id) await db.update(expenses).set(parsed.data).where(eq(expenses.id, id));
  else [{ id: expenseId }] = await db.insert(expenses).values({ ...parsed.data, createdBy: user.id }).returning({ id: expenses.id });
  if (attachmentId && expenseId) {
    // يُربط المرفق المرفوع للتو فقط، لا مرفق مصروف آخر.
    await db
      .update(attachments)
      .set({ expenseId })
      .where(and(eq(attachments.id, attachmentId), or(isNull(attachments.expenseId), eq(attachments.expenseId, expenseId))));
  }
  refresh();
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
  await requireUser();
  const db = await getDb();
  await db.delete(expenses).where(eq(expenses.id, id));
  refresh();
  return { ok: true };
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
  await requireUser();
  const parsed = operatingCostSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  if (id) await db.update(operatingCosts).set(parsed.data).where(eq(operatingCosts.id, id));
  else await db.insert(operatingCosts).values(parsed.data);
  refresh();
  return { ok: true };
}

export async function deleteOperatingCost(id: string): Promise<ActionResult> {
  await requireUser();
  const db = await getDb();
  await db.delete(operatingCosts).where(eq(operatingCosts.id, id));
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
  if (id) await db.update(payments).set(data).where(eq(payments.id, id));
  else await db.insert(payments).values({ ...data, createdBy: user.id });
  refresh();
  return { ok: true };
}

export async function deletePayment(id: string): Promise<ActionResult> {
  await requireUser();
  const db = await getDb();
  await db.delete(payments).where(eq(payments.id, id));
  refresh();
  return { ok: true };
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
  await requireUser();
  const parsed = transferSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  await db.insert(transfers).values(parsed.data);
  refresh();
  return { ok: true };
}

export async function deleteTransfer(id: string): Promise<ActionResult> {
  await requireUser();
  const db = await getDb();
  await db.delete(transfers).where(eq(transfers.id, id));
  refresh();
  return { ok: true };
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
  refresh();
  return { ok: true };
}

export async function deleteContribution(id: string): Promise<ActionResult> {
  await requireAdmin();
  const db = await getDb();
  await db.delete(contributions).where(eq(contributions.id, id));
  refresh();
  return { ok: true };
}
