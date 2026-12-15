"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { clientActivities, clients, partners } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import { fail, formObject, invalid, zChoice, zDate, zNumberOr, zOptionalDate, zOptionalId, zRequiredText, zText, type ActionResult, zVatNumber, zYesNo } from "@/lib/validation";
import { ACTIVITY_KIND_KEYS, ACTIVITY_KINDS, SOURCE_KEYS, STAGE_KEYS, STAGES, type Stage } from "./constants";
import { findExisting, matchOwner, type ImportedClient } from "./import";
import { actorOf, audit, sar } from "../core/audit";

const clientSchema = z.object({
  name: zRequiredText("العميل / الجهة", 160),
  contactName: zText(120),
  phone: zText(40),
  email: zText(160),
  sector: zText(120),
  source: zChoice(SOURCE_KEYS, "المصدر"),
  stage: zChoice(STAGE_KEYS, "مرحلة البيع"),
  expectedValue: zNumberOr("القيمة المتوقعة", 0),
  interest: zText(200),
  need: zText(1000),
  nextStep: zText(300),
  followUpDate: zOptionalDate,
  notes: zText(2000),
  ownerId: zOptionalId,
  interviewedAt: zOptionalDate,
  painConfirmed: zYesNo,
  needsTaxInvoice: zYesNo,
  vatNumber: zVatNumber,
  address: zText(300),
});

export async function saveClient(id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = clientSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  if (parsed.data.interviewedAt && parsed.data.interviewedAt > todayISO()) {
    return { ok: false, message: "تاريخ المقابلة في المستقبل.", fieldErrors: { interviewedAt: "سجّل المقابلة بعد حدوثها." } };
  }
  const db = await getDb();
  let savedId = id;
  if (id) await db.update(clients).set(parsed.data).where(eq(clients.id, id));
  else [{ id: savedId }] = await db.insert(clients).values(parsed.data).returning({ id: clients.id });
  await audit(actorOf(user), { action: id ? "update" : "create", entity: "client", entityId: savedId, summary: `${id ? "عدّل" : "أضاف"} العميل «${parsed.data.name}»` });
  revalidatePath("/", "layout");
  return { ok: true, id: savedId ?? undefined };
}

export async function deleteClient(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [row] = await db.delete(clients).where(eq(clients.id, id)).returning({ name: clients.name });
  if (row) await audit(actorOf(user), { action: "delete", entity: "client", entityId: id, summary: `حذف العميل «${row.name}»` });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** نقل العميل بين مراحل البيع (من لوحة المسار بالسحب أو القائمة). */
export async function setClientStage(id: string, stage: string): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = z.enum(STAGE_KEYS).safeParse(stage);
  if (!parsed.success) return fail("مرحلة غير معروفة.");
  const db = await getDb();
  const [before] = await db.select({ name: clients.name, stage: clients.stage, value: clients.expectedValue }).from(clients).where(eq(clients.id, id)).limit(1);
  if (!before) return fail("العميل غير موجود.");
  if (before.stage === parsed.data) return { ok: true };
  await db.update(clients).set({ stage: parsed.data }).where(eq(clients.id, id));
  await audit(actorOf(user), {
    action: "status",
    entity: "client",
    entityId: id,
    summary: `نقل «${before.name}» من «${STAGES[before.stage as Stage]?.label ?? before.stage}» إلى «${STAGES[parsed.data].label}»`,
    amount: before.value || null,
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `نُقل إلى «${STAGES[parsed.data].label}».` };
}

const activitySchema = z.object({
  kind: zChoice(ACTIVITY_KIND_KEYS, "نوع التواصل"),
  date: zDate(),
  summary: zRequiredText("ما الذي حدث", 2000),
  // تحديث العميل بعد التواصل (اختياري): المرحلة والخطوة التالية وموعدها.
  stage: z.preprocess((v) => (v === "" || v == null ? undefined : v), z.enum(STAGE_KEYS).optional()),
  nextStep: z.preprocess((v) => (v == null ? undefined : v), zText(300).optional()),
  followUpDate: z.preprocess((v) => (v == null ? undefined : v), zOptionalDate.optional()),
});

/** تسجيل تواصل مع العميل، مع تحديث خطوته التالية في نفس الحركة. */
export async function logClientActivity(clientId: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = activitySchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const { kind, date, summary, stage, nextStep, followUpDate } = parsed.data;
  if (date > todayISO()) return { ok: false, message: "التاريخ في المستقبل.", fieldErrors: { date: "لا يمكن تسجيل تواصل لم يحدث بعد." } };
  const db = await getDb();
  const [client] = await db.select({ name: clients.name, stage: clients.stage }).from(clients).where(eq(clients.id, clientId)).limit(1);
  if (!client) return fail("العميل غير موجود.");
  const patch: Partial<typeof clients.$inferInsert> = {};
  if (stage && stage !== client.stage) patch.stage = stage;
  if (nextStep !== undefined) patch.nextStep = nextStep;
  if (followUpDate !== undefined) patch.followUpDate = followUpDate;
  await db.transaction(async (tx) => {
    await tx.insert(clientActivities).values({ clientId, kind, date, summary, userId: user.id });
    if (Object.keys(patch).length) await tx.update(clients).set(patch).where(eq(clients.id, clientId));
  });
  await audit(actorOf(user), { action: "create", entity: "activity", entityId: clientId, summary: `سجّل ${ACTIVITY_KINDS[kind]} مع «${client.name}»` });
  if (patch.stage) {
    await audit(actorOf(user), { action: "status", entity: "client", entityId: clientId, summary: `نقل «${client.name}» إلى «${STAGES[patch.stage as Stage].label}»` });
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "سُجّل التواصل." };
}

export async function deleteClientActivity(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [row] = await db.delete(clientActivities).where(eq(clientActivities.id, id)).returning({ clientId: clientActivities.clientId, summary: clientActivities.summary });
  if (row) await audit(actorOf(user), { action: "delete", entity: "activity", entityId: row.clientId, summary: `حذف ملاحظة تواصل: ${row.summary.slice(0, 60)}` });
  revalidatePath("/", "layout");
  return { ok: true };
}

const MAX_IMPORT = 1000;

const importedSchema = z.object({
  line: z.number().int(),
  name: zRequiredText("الاسم", 160),
  stage: z.enum(STAGE_KEYS),
  contactName: zText(120),
  source: z.enum(SOURCE_KEYS),
  interest: zText(200),
  expectedValue: z.number().min(0).max(1e10),
  followUpDate: zOptionalDate,
  owner: zText(120),
  lastContact: zOptionalDate,
  need: zText(1000),
  email: zText(160),
  nextStep: zText(300),
  phone: zText(40),
  sector: zText(120),
  notes: zText(2000),
});

/**
 * استيراد العملاء من CSV بعد المعاينة. يعيد التحقق من كل صف، ويتجاوز الموجود (بالاسم أو البريد أو الجوال)
 * أو يحدّثه إن طُلب. «آخر تواصل» يصبح ملاحظة في الخط الزمني للعميل.
 */
export async function importClients(items: ImportedClient[], opts: { updateExisting?: boolean } = {}): Promise<ActionResult & { created?: number; updated?: number; skipped?: number }> {
  const user = await requireUser();
  if (!Array.isArray(items) || items.length === 0) return fail("لا صفوف للاستيراد.");
  if (items.length > MAX_IMPORT) return fail(`الحد ${MAX_IMPORT} صف في المرة الواحدة.`);
  const rows: z.infer<typeof importedSchema>[] = [];
  for (const item of items) {
    const parsed = importedSchema.safeParse(item);
    if (!parsed.success) return fail(`السطر ${Number(item?.line) || "؟"}: ${parsed.error.issues[0]?.message ?? "بيانات غير صالحة"}`);
    rows.push(parsed.data);
  }
  const db = await getDb();
  const existing = await db.select({ id: clients.id, name: clients.name, email: clients.email, phone: clients.phone }).from(clients);
  const partnerRows = await db.select({ id: partners.id, name: partners.name }).from(partners);
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let value = 0;
  await db.transaction(async (tx) => {
    for (const r of rows) {
      const ownerId = matchOwner(r.owner, partnerRows);
      const fields = {
        name: r.name,
        stage: r.stage,
        contactName: r.contactName,
        source: r.source,
        interest: r.interest,
        expectedValue: r.expectedValue,
        followUpDate: r.followUpDate,
        need: r.need,
        email: r.email,
        nextStep: r.nextStep,
        phone: r.phone,
        sector: r.sector,
        notes: r.notes,
        ownerId,
      };
      const match = findExisting(r, existing);
      let clientId: string;
      if (match) {
        if (!opts.updateExisting) {
          skipped++;
          continue;
        }
        // التحديث لا يمسح ما عندنا بقيمة فارغة من الملف.
        const patch = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== "" && v !== null && v !== 0));
        await tx.update(clients).set(patch).where(eq(clients.id, match.id));
        clientId = match.id;
        updated++;
      } else {
        [{ id: clientId }] = await tx.insert(clients).values(fields).returning({ id: clients.id });
        existing.push({ id: clientId, name: r.name, email: r.email, phone: r.phone });
        created++;
        value += r.expectedValue;
      }
      if (r.lastContact) await tx.insert(clientActivities).values({ clientId, kind: "note", date: r.lastContact, summary: "آخر تواصل مسجّل في Notion قبل الانتقال للنظام.", userId: user.id });
    }
  });
  await audit(actorOf(user), {
    action: "create",
    entity: "client",
    summary: `استورد ${created} عميل${updated ? ` وحدّث ${updated}` : ""} من ملف CSV${value ? ` (فرص بقيمة ${sar(value)})` : ""}`,
  });
  revalidatePath("/", "layout");
  const parts = [created && `أُضيف ${created} عميل`, updated && `حُدّث ${updated}`, skipped && `تُجوهل ${skipped} موجود مسبقاً`].filter(Boolean);
  return { ok: true, message: parts.length ? `${parts.join("، ")}.` : "لا جديد للاستيراد.", created, updated, skipped };
}
