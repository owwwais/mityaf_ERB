"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { activityLog, attachments, expenses, payments, timeLogs, transfers } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/validation";
import { actorOf, audit, UNDO_WINDOW_MS } from "./audit";

const RESTORABLE = {
  expense: expenses,
  payment: payments,
  transfer: transfers,
  time_log: timeLogs,
} as const;
type Restorable = keyof typeof RESTORABLE;

/** JSON يحوّل التواريخ إلى نصوص؛ نعيد حقول الطوابع الزمنية (…At) إلى Date قبل الإدراج. */
function revive(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) out[key] = key.endsWith("At") && typeof value === "string" ? new Date(value) : value;
  return out;
}

/** يعيد سجلاً محذوفاً كما كان (بالمعرّف نفسه) من نسخته في سجل النشاط. */
export async function undoDelete(logId: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [entry] = await db.select().from(activityLog).where(eq(activityLog.id, logId)).limit(1);
  if (!entry || entry.action !== "delete" || !Object.hasOwn(RESTORABLE, entry.entity)) return fail("هذا الحدث لا يمكن التراجع عنه.");
  if (entry.restoredAt) return fail("استُعيد هذا السجل مسبقاً.");
  if (Date.now() - entry.createdAt.getTime() > UNDO_WINDOW_MS) return fail("مضى أكثر من يوم على الحذف؛ أدخل السجل من جديد.");

  const snapshot = entry.snapshot as {
    row?: Record<string, unknown>;
    attachmentIds?: string[];
  } | null;
  if (!snapshot?.row) return fail("لا توجد نسخة محفوظة لهذا السجل.");
  const table = RESTORABLE[entry.entity as Restorable];

  try {
    await db.transaction(async (tx) => {
      // يمنع استعادتين متزامنتين: من يعلّم الحدث أولاً هو من يستعيد.
      const claimed = await tx
        .update(activityLog)
        .set({ restoredAt: new Date() })
        .where(and(eq(activityLog.id, logId), isNull(activityLog.restoredAt)))
        .returning({ id: activityLog.id });
      if (!claimed.length) throw new Error("already-restored");
      await tx.insert(table).values(revive(snapshot.row!) as never);
      if (entry.entity === "expense" && snapshot.attachmentIds?.length) {
        await tx
          .update(attachments)
          .set({ expenseId: entry.entityId })
          .where(and(inArray(attachments.id, snapshot.attachmentIds), isNull(attachments.expenseId)));
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message === "already-restored") return fail("استُعيد هذا السجل مسبقاً.");
    console.error("[undo] restore failed", error);
    // غالباً حُذف ما يرتبط به (مشروع أو فئة) بعد الحذف.
    return fail("تعذّرت الاستعادة: ربما حُذف المشروع أو الفئة المرتبطة به.");
  }

  await audit(actorOf(user), {
    action: "restore",
    entity: entry.entity as Restorable,
    entityId: entry.entityId,
    summary: `تراجع عن: ${entry.summary}`,
    amount: entry.amount,
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "استُعيد السجل." };
}
