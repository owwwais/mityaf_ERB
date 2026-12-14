"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { payments, subscriptions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import { fail, formObject, invalid, zChoice, zDate, zNumber, zOptionalDate, zOptionalId, zText, type ActionResult } from "@/lib/validation";
import { METHOD_KEYS } from "../finance/constants";
import { SUBSCRIPTION_STATUS_KEYS } from "./constants";
import { actorOf, audit } from "../core/audit";

const refresh = () => revalidatePath("/", "layout");

const subscriptionSchema = z.object({
  clientId: zOptionalId,
  serviceId: zOptionalId,
  projectId: zOptionalId,
  plan: zText(120),
  amount: zNumber("السعر", { positive: true }),
  cycle: zChoice(["monthly", "yearly"], "الدورة"),
  status: zChoice(SUBSCRIPTION_STATUS_KEYS, "الحالة"),
  startDate: zDate("أول موعد فوترة"),
  endedAt: zOptionalDate,
  notes: zText(1000),
});

export async function saveSubscription(id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = subscriptionSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const data = { ...parsed.data };
  if (data.status === "cancelled" && !data.endedAt) data.endedAt = todayISO();
  if (data.status !== "cancelled") data.endedAt = null;
  if (!data.clientId && !data.projectId) {
    return { ok: false, message: "اختر العميل.", fieldErrors: { clientId: "حقل مطلوب" } };
  }
  const db = await getDb();
  if (id) await db.update(subscriptions).set(data).where(eq(subscriptions.id, id));
  else await db.insert(subscriptions).values(data);
  await audit(actorOf(user), { action: id ? "update" : "create", entity: "subscription", entityId: id, summary: `${id ? "عدّل" : "أضاف"} اشتراك${data.plan ? ` «${data.plan}»` : ""}`, amount: data.amount });
  refresh();
  return { ok: true };
}

export async function deleteSubscription(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  // دفعاته تبقى إيراداً مسجّلاً.
  const [row] = await db.delete(subscriptions).where(eq(subscriptions.id, id)).returning();
  if (row) await audit(actorOf(user), { action: "delete", entity: "subscription", entityId: id, summary: `حذف اشتراك${row.plan ? ` «${row.plan}»` : ""}`, amount: row.amount });
  refresh();
  return { ok: true };
}

const renewalSchema = z.object({
  amount: zNumber("المبلغ", { positive: true }),
  date: zDate(),
  receivedBy: zOptionalId,
  method: zChoice(METHOD_KEYS, "طريقة الدفع"),
  notes: zText(500),
});

/** يسجّل دفعة تجديد مرتبطة بالاشتراك؛ موعد الاستحقاق التالي يتقدّم تلقائياً. */
export async function recordRenewal(subscriptionId: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = renewalSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.id, subscriptionId)).limit(1);
  if (!sub) return fail("الاشتراك غير موجود.");
  await db.insert(payments).values({
    ...parsed.data,
    kind: "subscription",
    subscriptionId: sub.id,
    clientId: sub.clientId,
    projectId: sub.projectId,
    createdBy: user.id,
  });
  await audit(actorOf(user), { action: "create", entity: "payment", entityId: sub.id, summary: `سجّل دفعة تجديد اشتراك${sub.plan ? ` «${sub.plan}»` : ""}`, amount: parsed.data.amount });
  refresh();
  return { ok: true };
}
