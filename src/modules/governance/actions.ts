"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { approvals, expenses, quotes, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fail, invalid, zText, type ActionResult } from "@/lib/validation";
import { actorOf, audit, sar } from "../core/audit";
import { getPricingContext } from "../pricing/queries";
import { quoteGate } from "./gate";
import { APPROVAL_REASONS, canDecide, expenseFingerprint } from "./rules";

const refresh = () => revalidatePath("/", "layout");
const noteSchema = z.object({ note: zText(500) });

/** يطلب موافقة الشريك على العرض بسعره الحالي، مع سبب مختصر يراه الشريك. */
export async function requestQuoteApproval(quoteId: string, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = noteSchema.safeParse({ note: formData.get("note") ?? "" });
  if (!parsed.success) return invalid(parsed.error);
  const { note } = parsed.data;
  const db = await getDb();
  const [quote] = await db.select().from(quotes).where(eq(quotes.id, quoteId)).limit(1);
  if (!quote) return fail("العرض غير موجود.");
  if (quote.status === "accepted") return fail("العرض مقبول ومُحوَّل إلى مشروع.");
  const { rules, workload } = await getPricingContext();
  const gate = await quoteGate(db, quote, { minMarginPct: rules.minMarginPct, workloadLevel: workload.level });
  if (gate.state === "clear") return fail("هذا العرض لا يحتاج موافقة.");
  if (gate.state === "pending" || gate.state === "approved") return { ok: true };

  const why = gate.reasons.map((r) => APPROVAL_REASONS[r]).join("، ");
  await db.transaction(async (tx) => {
    // طلب واحد معلّق لكل عرض: الأحدث يحل محل ما قبله.
    await tx.delete(approvals).where(and(eq(approvals.kind, "quote"), eq(approvals.entityId, quoteId), eq(approvals.status, "pending")));
    await tx.insert(approvals).values({
      kind: "quote",
      entityId: quoteId,
      reasons: gate.reasons,
      summary: `العرض ${quote.number} «${quote.title}» بهامش ${Math.round(quote.marginPct)}٪`,
      amount: quote.price,
      fingerprint: gate.fingerprint,
      requestNote: note,
      requestedBy: user.id,
    });
  });
  await audit(actorOf(user), { action: "create", entity: "approval", entityId: quoteId, summary: `طلب موافقة شريكه على العرض ${quote.number} (${why})`, amount: quote.price });
  refresh();
  return { ok: true, message: "أُرسل الطلب لشريكك." };
}

/** يوافق الشريك أو يعترض. لا يقرر صاحب الطلب في طلبه إلا إن لم يوجد حساب آخر. */
export async function decideApproval(approvalId: string, decision: "approved" | "rejected", formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = noteSchema.safeParse({ note: formData.get("note") ?? "" });
  if (!parsed.success) return invalid(parsed.error);
  const { note } = parsed.data;
  if (decision !== "approved" && decision !== "rejected") return fail("قرار غير معروف.");
  if (decision === "rejected" && !note) return { ok: false, message: "اكتب سبب الاعتراض ليعرف شريكك ما يعدّله.", fieldErrors: { note: "حقل مطلوب" } };

  const db = await getDb();
  const [approval] = await db.select().from(approvals).where(eq(approvals.id, approvalId)).limit(1);
  if (!approval) return fail("الطلب غير موجود.");
  const [{ others }] = await db.select({ others: count() }).from(users).where(ne(users.id, user.id));
  const check = canDecide(approval, user.id, others);
  if (!check.ok) return fail(check.message);

  // الشريك يوافق على ما يراه الآن: إن تغيّر السجل بعد الطلب فالطلب قديم.
  if (approval.kind === "quote") {
    const [quote] = await db.select({ price: quotes.price, marginPct: quotes.marginPct }).from(quotes).where(eq(quotes.id, approval.entityId)).limit(1);
    if (!quote) return fail("العرض حُذف.");
    const { rules, workload } = await getPricingContext();
    const gate = await quoteGate(db, { id: approval.entityId, ...quote }, { minMarginPct: rules.minMarginPct, workloadLevel: workload.level });
    if (gate.fingerprint !== approval.fingerprint) return fail("تغيّر العرض بعد الطلب؛ يحتاج صاحبه أن يطلب الموافقة من جديد.");
  } else {
    const [expense] = await db.select({ amount: expenses.amount }).from(expenses).where(eq(expenses.id, approval.entityId)).limit(1);
    if (!expense) return fail("المصروف حُذف.");
    if (expenseFingerprint(expense.amount) !== approval.fingerprint) return fail("تغيّر مبلغ المصروف بعد الطلب؛ حدّث الصفحة.");
  }

  const [updated] = await db
    .update(approvals)
    .set({ status: decision, decidedBy: user.id, decidedAt: new Date(), decisionNote: check.self ? `اعتماد ذاتي: لا يوجد حساب آخر في النظام.${note ? ` ${note}` : ""}` : note })
    .where(and(eq(approvals.id, approvalId), eq(approvals.status, "pending")))
    .returning({ id: approvals.id });
  if (!updated) return fail("حُسم هذا الطلب للتو.");

  const verb = decision === "approved" ? (check.self ? "اعتمد بنفسه" : "وافق على") : "اعترض على";
  await audit(actorOf(user), {
    action: "status",
    entity: "approval",
    entityId: approval.entityId,
    summary: `${verb} ${approval.summary}${note ? `: ${note}` : ""}`,
    amount: approval.amount,
  });
  refresh();
  return { ok: true, message: decision === "approved" ? `وُوفق على ${approval.kind === "quote" ? "العرض" : `المصروف (${sar(approval.amount)})`}.` : "سُجّل الاعتراض." };
}
