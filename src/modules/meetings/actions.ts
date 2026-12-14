"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { weeklyReviews } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fail, formObject, invalid, zText, zOptionalId, type ActionResult } from "@/lib/validation";
import type { Priority } from "./schema";
import { actorOf, audit } from "../core/audit";

const reviewSchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "أسبوع غير صالح"),
  done: zText(4000),
  blockers: zText(4000),
  decisions: zText(4000),
  notes: zText(4000),
});

const prioritySchema = z.object({ text: zText(300), ownerId: zOptionalId, done: z.boolean() });

/** يحفظ محضر الأسبوع، وينشئه إن لم يوجد. حتى ثلاث أولويات. */
export async function saveReview(formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const raw = formObject(formData);
  const parsed = reviewSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error);

  const priorities: Priority[] = [];
  for (let i = 0; i < 3; i++) {
    const p = prioritySchema.safeParse({ text: raw[`p${i}_text`], ownerId: raw[`p${i}_owner`], done: raw[`p${i}_done`] === "true" });
    if (!p.success) return invalid(p.error);
    if (p.data.text) priorities.push(p.data);
  }

  const db = await getDb();
  const values = { ...parsed.data, priorities, updatedAt: new Date() };
  await db
    .insert(weeklyReviews)
    .values({ ...values, createdBy: user.id })
    .onConflictDoUpdate({ target: weeklyReviews.weekStart, set: values });
  await audit(actorOf(user), { action: "update", entity: "review", entityId: parsed.data.weekStart, summary: `حدّث محضر أسبوع ${parsed.data.weekStart}` });
  revalidatePath("/meetings");
  revalidatePath("/");
  return { ok: true, message: "حُفظ محضر الأسبوع." };
}

/** يعلّم أولوية من أسبوع سابق كمنجزة أو غير منجزة. */
export async function togglePriority(reviewId: string, index: number): Promise<ActionResult> {
  await requireUser(); // تبديل حالة أولوية لا يُسجَّل: تغيير صغير ومتكرر.
  const db = await getDb();
  const [review] = await db.select().from(weeklyReviews).where(eq(weeklyReviews.id, reviewId)).limit(1);
  if (!review || !review.priorities[index]) return fail("الأولوية غير موجودة.");
  const priorities = review.priorities.map((p, i) => (i === index ? { ...p, done: !p.done } : p));
  await db.update(weeklyReviews).set({ priorities, updatedAt: new Date() }).where(eq(weeklyReviews.id, reviewId));
  revalidatePath("/meetings");
  return { ok: true };
}
