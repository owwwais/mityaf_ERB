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
  fail,
  type ActionResult,
} from "@/lib/validation";
import { PROJECT_STATUS_KEYS } from "./constants";
import { defaultSchedule } from "./installments";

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
    notes: zText(2000),
  })
  .refine((v) => v.type !== "individual" || v.executorId, { message: "المشروع الفردي يحتاج منفّذاً.", path: ["executorId"] });

export async function saveProject(id: string | null, formData: FormData): Promise<ActionResult> {
  await requireUser();
  const parsed = projectSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  let savedId = id;
  if (id) await db.update(projects).set(parsed.data).where(eq(projects.id, id));
  else [{ id: savedId }] = await db.insert(projects).values(parsed.data).returning({ id: projects.id });
  refresh();
  return { ok: true, id: savedId ?? undefined };
}

export async function deleteProject(id: string): Promise<ActionResult> {
  await requireUser();
  const db = await getDb();
  // سجل الساعات يُحذف مع المشروع؛ المصروفات والدفعات تبقى وتصبح عامة.
  await db.delete(projects).where(eq(projects.id, id));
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

export async function saveTimeLog(formData: FormData): Promise<ActionResult> {
  await requireUser();
  const parsed = timeLogSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  await db.insert(timeLogs).values(parsed.data);
  refresh();
  return { ok: true };
}

export async function deleteTimeLog(id: string): Promise<ActionResult> {
  await requireUser();
  const db = await getDb();
  await db.delete(timeLogs).where(eq(timeLogs.id, id));
  refresh();
  return { ok: true };
}

// ───────────────────────── جدول الدفعات ─────────────────────────

const installmentSchema = z.object({
  title: zRequiredText("وصف القسط", 120),
  amount: zNumber("المبلغ", { positive: true }),
  dueDate: zOptionalDate,
  notes: zText(500),
});

export async function saveInstallment(projectId: string, id: string | null, formData: FormData): Promise<ActionResult> {
  await requireUser();
  const parsed = installmentSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  if (id) {
    await db.update(installments).set(parsed.data).where(eq(installments.id, id));
  } else {
    const [{ n }] = await db.select({ n: count() }).from(installments).where(eq(installments.projectId, projectId));
    await db.insert(installments).values({ ...parsed.data, projectId, sort: n });
  }
  refresh();
  return { ok: true };
}

export async function deleteInstallment(id: string): Promise<ActionResult> {
  await requireUser();
  const db = await getDb();
  // الدفعات المرتبطة به تبقى، وتصبح غير مخصصة فتملأ أقدم قسط.
  await db.delete(installments).where(eq(installments.id, id));
  refresh();
  return { ok: true };
}

/** ينشئ الجدول الافتراضي (دفعة مقدمة والباقي عند التسليم) لمشروع بلا أقساط. */
export async function generateSchedule(projectId: string): Promise<ActionResult> {
  await requireUser();
  const db = await getDb();
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) return fail("المشروع غير موجود.");
  if (project.price <= 0) return fail("حدّد سعر المشروع أولاً.");
  const [{ n }] = await db.select({ n: count() }).from(installments).where(eq(installments.projectId, projectId));
  if (n > 0) return fail("للمشروع جدول دفعات مسبقاً.");
  const [config] = await db.select({ downPaymentPct: settings.downPaymentPct }).from(settings).where(eq(settings.id, 1)).limit(1);
  const rows = defaultSchedule({ price: project.price, downPaymentPct: config?.downPaymentPct ?? 50, startDate: project.startDate ?? todayISO() });
  if (rows.length) await db.insert(installments).values(rows.map((r, sort) => ({ ...r, projectId, sort })));
  refresh();
  return { ok: true };
}
