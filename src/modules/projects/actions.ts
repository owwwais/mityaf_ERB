"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { installments, projects, settings, timeLogs } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import {
  formObject,
  invalid,
  zChoice,
  zDate,
  zId,
  zNumber,
  zNumberOr,
  zOptionalDate,
  zOptionalId,
  zRequiredText,
  zText,
  zCheckbox,
  fail,
  type ActionResult,
} from "@/lib/validation";
import { PROJECT_STATUSES, PROJECT_STATUS_KEYS } from "./constants";
import { defaultSchedule } from "./installments";
import { actorOf, audit } from "../core/audit";

const refresh = () => revalidatePath("/", "layout");

const projectSchema = z
  .object({
    name: zRequiredText("اسم المشروع", 160),
    clientId: zOptionalId,
    type: zChoice(["joint", "individual"], "نوع المشروع"),
    billing: zChoice(["one_time", "monthly"], "الفوترة"),
    finderId: zOptionalId,
    executorId: zOptionalId,
    status: zChoice(PROJECT_STATUS_KEYS, "الحالة"),
    price: zNumberOr("السعر", 0),
    estimatedHours: zNumberOr("الساعات المقدّرة", 0),
    startDate: zOptionalDate,
    dueDate: zOptionalDate,
    deliveredAt: zOptionalDate,
    basedOnProduct: zCheckbox,
    notes: zText(2000),
  })
  .refine((v) => v.type !== "individual" || v.executorId, { message: "المشروع الفردي يحتاج منفّذاً.", path: ["executorId"] });

export async function saveProject(id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = projectSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const data = { ...parsed.data };
  // تاريخ التسليم الفعلي يخص المشروع المسلَّم: يُملأ باليوم إن تُرك فارغاً، ويُمسح إن عاد المشروع جارياً.
  const finished = data.status === "delivered" || data.status === "closed";
  if (!finished && PROJECT_STATUSES[data.status].open) data.deliveredAt = null;
  else if (finished && !data.deliveredAt) data.deliveredAt = todayISO();
  if (data.deliveredAt && data.deliveredAt > todayISO()) {
    return { ok: false, message: "تاريخ التسليم في المستقبل.", fieldErrors: { deliveredAt: "علّم المشروع مُسلَّماً بعد تسليمه." } };
  }
  const db = await getDb();
  let savedId = id;
  if (id) await db.update(projects).set(data).where(eq(projects.id, id));
  else [{ id: savedId }] = await db.insert(projects).values(data).returning({ id: projects.id });
  await audit(actorOf(user), { action: id ? "update" : "create", entity: "project", entityId: savedId, summary: `${id ? "عدّل" : "أنشأ"} المشروع «${data.name}»`, amount: data.price || null });
  refresh();
  return { ok: true, id: savedId ?? undefined };
}

export async function deleteProject(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  // سجل الساعات يُحذف مع المشروع؛ المصروفات والدفعات تبقى وتصبح عامة.
  const [row] = await db.delete(projects).where(eq(projects.id, id)).returning({ name: projects.name, price: projects.price });
  if (row) await audit(actorOf(user), { action: "delete", entity: "project", entityId: id, summary: `حذف المشروع «${row.name}» وسجل ساعاته`, amount: row.price });
  refresh();
  redirect("/projects");
}

const timeLogSchema = z.object({
  projectId: zId("المشروع"),
  partnerId: zId("الشريك"),
  date: zDate(),
  hours: zNumber("الساعات", { positive: true, max: 24 }),
  note: zText(300),
});

export async function saveTimeLog(id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = timeLogSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  let logId = id;
  if (id) {
    const [row] = await db.update(timeLogs).set(parsed.data).where(eq(timeLogs.id, id)).returning({ id: timeLogs.id });
    if (!row) return fail("السجل غير موجود.");
  } else [{ id: logId }] = await db.insert(timeLogs).values(parsed.data).returning({ id: timeLogs.id });
  await audit(actorOf(user), {
    action: id ? "update" : "create",
    entity: "time_log",
    entityId: logId,
    summary: `${id ? "عدّل سجل" : "سجّل"} ${parsed.data.hours} ساعة${parsed.data.note ? `: ${parsed.data.note}` : ""}`,
  });
  refresh();
  return { ok: true, message: id ? "حُفظ التعديل" : `سُجّلت ${parsed.data.hours} ساعة` };
}

export async function deleteTimeLog(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [row] = await db.delete(timeLogs).where(eq(timeLogs.id, id)).returning();
  if (!row) return fail("السجل غير موجود.");
  const undoId = await audit(actorOf(user), { action: "delete", entity: "time_log", entityId: id, summary: `حذف ${row.hours} ساعة من سجل الساعات`, snapshot: { row } });
  refresh();
  return { ok: true, message: `حُذفت ${row.hours} ساعة`, undoId: undoId ?? undefined };
}

// ───────────────────────── جدول الدفعات ─────────────────────────

const installmentSchema = z.object({
  title: zRequiredText("وصف القسط", 120),
  amount: zNumber("المبلغ", { positive: true }),
  dueDate: zOptionalDate,
  notes: zText(500),
});

export async function saveInstallment(projectId: string, id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = installmentSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  if (id) {
    await db.update(installments).set(parsed.data).where(eq(installments.id, id));
  } else {
    const [{ n }] = await db.select({ n: count() }).from(installments).where(eq(installments.projectId, projectId));
    await db.insert(installments).values({ ...parsed.data, projectId, sort: n });
  }
  await audit(actorOf(user), { action: id ? "update" : "create", entity: "installment", entityId: id, summary: `${id ? "عدّل" : "أضاف"} القسط «${parsed.data.title}»`, amount: parsed.data.amount });
  refresh();
  return { ok: true };
}

export async function deleteInstallment(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  // الدفعات المرتبطة به تبقى، وتصبح غير مخصصة فتملأ أقدم قسط.
  const [row] = await db.delete(installments).where(eq(installments.id, id)).returning();
  if (row) await audit(actorOf(user), { action: "delete", entity: "installment", entityId: id, summary: `حذف القسط «${row.title}»`, amount: row.amount });
  refresh();
  return { ok: true };
}

/** ينشئ الجدول الافتراضي (دفعة مقدمة والباقي عند التسليم) لمشروع بلا أقساط. */
export async function generateSchedule(projectId: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) return fail("المشروع غير موجود.");
  if (project.price <= 0) return fail("حدّد سعر المشروع أولاً.");
  const [{ n }] = await db.select({ n: count() }).from(installments).where(eq(installments.projectId, projectId));
  if (n > 0) return fail("للمشروع جدول دفعات مسبقاً.");
  const [config] = await db.select({ downPaymentPct: settings.downPaymentPct }).from(settings).where(eq(settings.id, 1)).limit(1);
  const rows = defaultSchedule({ price: project.price, downPaymentPct: config?.downPaymentPct ?? 50, startDate: project.startDate ?? todayISO() });
  if (rows.length) await db.insert(installments).values(rows.map((r, sort) => ({ ...r, projectId, sort })));
  await audit(actorOf(user), { action: "create", entity: "installment", entityId: projectId, summary: `أنشأ جدول دفعات «${project.name}»`, amount: project.price });
  refresh();
  return { ok: true };
}
