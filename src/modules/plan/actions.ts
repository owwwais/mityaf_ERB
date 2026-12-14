"use server";

import { revalidatePath } from "next/cache";
import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { clientActivities, clients, goals, hypothesisNotes } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import { fail, formObject, invalid, zChoice, zDate, zNumberOr, zOptionalDate, zOptionalId, zRequiredText, zText, zYesNo, type ActionResult } from "@/lib/validation";
import { actorOf, audit } from "../core/audit";
import { GOAL_METRIC_KEYS, PLAN_GOALS } from "./goals";
import { HYPOTHESES } from "./hypotheses";

const refresh = () => revalidatePath("/", "layout");

const goalSchema = z
  .object({
    phase: z.coerce.number().int().min(1, "المرحلة غير معروفة").max(3, "المرحلة غير معروفة"),
    title: zRequiredText("الهدف", 160),
    metric: zChoice(GOAL_METRIC_KEYS, "طريقة القياس"),
    target: zNumberOr("المستهدف", 0, { min: 0 }),
    current: zNumberOr("الرقم الحالي", 0, { min: 0 }),
    dueDate: zOptionalDate,
    notes: zText(1000),
  })
  .refine((v) => v.metric === "milestone" || v.target > 0, { message: "حدّد رقماً مستهدفاً أكبر من صفر.", path: ["target"] });

export async function saveGoal(id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = goalSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { metric, target, current, ...rest } = parsed.data;
  const values = { ...rest, metric, target: metric === "milestone" ? null : target, current: metric === "manual" ? current : 0 };
  const db = await getDb();
  let savedId = id;
  if (id) {
    const [row] = await db.update(goals).set(values).where(eq(goals.id, id)).returning({ id: goals.id });
    if (!row) return fail("الهدف غير موجود.");
  } else {
    [{ id: savedId }] = await db.insert(goals).values(values).returning({ id: goals.id });
  }
  await audit(actorOf(user), { action: id ? "update" : "create", entity: "goal", entityId: savedId, summary: `${id ? "عدّل" : "أضاف"} هدف المرحلة ${values.phase}: «${values.title}»` });
  refresh();
  return { ok: true, message: id ? "حُفظ الهدف." : "أُضيف الهدف." };
}

export async function deleteGoal(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [row] = await db.delete(goals).where(eq(goals.id, id)).returning({ title: goals.title });
  if (row) await audit(actorOf(user), { action: "delete", entity: "goal", entityId: id, summary: `حذف الهدف «${row.title}»` });
  refresh();
  return { ok: true };
}

/** تعليم إنجاز كتمّ أو إعادته. */
export async function toggleMilestone(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [goal] = await db.select({ title: goals.title, metric: goals.metric, done: goals.done }).from(goals).where(eq(goals.id, id)).limit(1);
  if (!goal) return fail("الهدف غير موجود.");
  if (goal.metric !== "milestone") return fail("هذا الهدف يُقاس برقم لا بعلامة.");
  const done = !goal.done;
  await db.update(goals).set({ done, doneAt: done ? todayISO() : null }).where(eq(goals.id, id));
  await audit(actorOf(user), { action: "status", entity: "goal", entityId: id, summary: done ? `أنجز «${goal.title}»` : `أعاد «${goal.title}» إلى غير منجز` });
  refresh();
  return { ok: true, message: done ? `أُنجز: ${goal.title}` : "أُعيد إلى غير منجز." };
}

/** تحديث رقم هدف يدوي (مثل عدد المنتجات العاملة). */
export async function setGoalValue(id: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.object({ current: zNumberOr("الرقم الحالي", 0, { min: 0 }) }).safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  const [goal] = await db.select({ title: goals.title, metric: goals.metric }).from(goals).where(eq(goals.id, id)).limit(1);
  if (!goal) return fail("الهدف غير موجود.");
  if (goal.metric !== "manual") return fail("هذا الهدف يُقاس تلقائياً من البيانات.");
  await db.update(goals).set({ current: parsed.data.current }).where(eq(goals.id, id));
  await audit(actorOf(user), { action: "update", entity: "goal", entityId: id, summary: `حدّث «${goal.title}» إلى ${parsed.data.current}` });
  refresh();
  return { ok: true, message: "حُدّث الرقم." };
}

/** يضيف أهداف خطة Notion مرة واحدة، حين لا أهداف بعد. */
export async function seedPlanGoals(): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [{ n }] = await db.select({ n: count() }).from(goals);
  if (n > 0) return fail("للخطة أهداف بالفعل.");
  await db.insert(goals).values(PLAN_GOALS.map((g, i) => ({ ...g, sort: i })));
  await audit(actorOf(user), { action: "create", entity: "goal", summary: `أضاف أهداف المراحل الثلاث من خطة Notion (${PLAN_GOALS.length})` });
  refresh();
  return { ok: true, message: "أُضيفت أهداف الخطة. عدّلوها كما تريان." };
}

const HYPOTHESIS_KEYS = HYPOTHESES.map((h) => h.key) as [string, ...string[]];

export async function saveHypothesisDecision(key: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const k = z.enum(HYPOTHESIS_KEYS).safeParse(key);
  if (!k.success) return fail("فرضية غير معروفة.");
  const parsed = z.object({ decision: zText(2000) }).safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  const values = { key: k.data, decision: parsed.data.decision, updatedBy: user.id, updatedAt: new Date() };
  await db.insert(hypothesisNotes).values(values).onConflictDoUpdate({ target: hypothesisNotes.key, set: values });
  const title = HYPOTHESES.find((h) => h.key === k.data)!.title;
  await audit(actorOf(user), { action: "update", entity: "hypothesis", summary: `كتب قراراً في فرضية «${title}»` });
  refresh();
  return { ok: true, message: "حُفظ القرار." };
}

const interviewSchema = z
  .object({
    clientId: zOptionalId,
    newClient: zText(160),
    date: zDate("تاريخ المقابلة"),
    painConfirmed: zYesNo,
    needsTaxInvoice: zYesNo,
    summary: zText(2000),
  })
  .refine((v) => v.clientId || v.newClient, { message: "اختر العميل أو اكتب اسم منشأة جديدة.", path: ["clientId"] });

/** مقابلة اكتشاف: تُسجَّل على العميل (أو تنشئه) وتظهر في خطه الزمني وتغذّي الفرضيات. */
export async function recordInterview(formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = interviewSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { clientId, newClient, date, painConfirmed, needsTaxInvoice, summary } = parsed.data;
  if (date > todayISO()) return { ok: false, message: "التاريخ في المستقبل.", fieldErrors: { date: "سجّل المقابلة بعد حدوثها." } };
  const db = await getDb();
  const answers = [
    painConfirmed == null ? null : painConfirmed ? "يؤكد أن طريقته الحالية تكلفه" : "لا يرى تكلفة تُذكر في طريقته الحالية",
    needsTaxInvoice == null ? null : needsTaxInvoice ? "يحتاج فاتورة ضريبية" : "لا يحتاج فاتورة ضريبية",
  ].filter(Boolean);
  const text = [`مقابلة اكتشاف${answers.length ? `: ${answers.join("، ")}` : ""}.`, summary].filter(Boolean).join("\n");

  let name = newClient;
  if (clientId) {
    const [row] = await db.select({ name: clients.name }).from(clients).where(eq(clients.id, clientId)).limit(1);
    if (!row) return fail("العميل غير موجود.");
    name = row.name;
  }
  const id = await db.transaction(async (tx) => {
    let target = clientId;
    if (target) {
      // سؤال لم يُطرح هذه المرة لا يمحو إجابة سابقة؛ التصحيح من بطاقة العميل.
      await tx
        .update(clients)
        .set({ interviewedAt: date, ...(painConfirmed != null && { painConfirmed }), ...(needsTaxInvoice != null && { needsTaxInvoice }) })
        .where(eq(clients.id, target));
    } else {
      [{ id: target }] = await tx
        .insert(clients)
        .values({ name: newClient, stage: "contacted", source: "direct", interviewedAt: date, painConfirmed, needsTaxInvoice })
        .returning({ id: clients.id });
    }
    await tx.insert(clientActivities).values({ clientId: target!, kind: "meeting", date, summary: text, userId: user.id });
    return target!;
  });
  await audit(actorOf(user), { action: "create", entity: "activity", entityId: id, summary: `سجّل مقابلة اكتشاف مع «${name}»` });
  refresh();
  return { ok: true, message: `سُجّلت المقابلة مع ${name}.` };
}
