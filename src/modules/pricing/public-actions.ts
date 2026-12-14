"use server";

// إجراءات صفحة العرض العامة: بلا تسجيل دخول، والرمز هو الصلاحية.

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { quotes } from "@/db/schema";
import { todayISO } from "@/lib/format";
import { fail, formObject, invalid, type ActionResult } from "@/lib/validation";
import { convertQuoteToProject } from "./convert";
import { TOKEN_PATTERN } from "./public";
import { audit } from "../core/audit";

/** يُستدعى من المتصفح بعد تحميل الصفحة، فلا تحتسب معاينات الروابط الآلية (واتساب وغيره). */
export async function markQuoteViewed(token: string): Promise<void> {
  if (!TOKEN_PATTERN.test(token)) return;
  const db = await getDb();
  await db
    .update(quotes)
    .set({
      viewCount: sql`${quotes.viewCount} + 1`,
      firstViewedAt: sql`coalesce(${quotes.firstViewedAt}, now())`,
      lastViewedAt: sql`now()`,
    })
    .where(eq(quotes.shareToken, token));
}

const acceptSchema = z.object({
  name: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().min(2, "اكتب اسمك الكامل").max(120, "الاسم طويل جداً")),
  note: z.preprocess((v) => (typeof v === "string" ? v.trim() : ""), z.string().max(1000, "الملاحظة طويلة جداً")),
  agree: z.literal("on", { error: "أكّد موافقتك على النطاق والسعر والشروط" }),
});

export async function acceptQuoteByToken(token: string, formData: FormData): Promise<ActionResult> {
  if (!TOKEN_PATTERN.test(token)) return fail("الرابط غير صالح.");
  const parsed = acceptSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);

  const db = await getDb();
  const [quote] = await db.select().from(quotes).where(eq(quotes.shareToken, token)).limit(1);
  if (!quote) return fail("الرابط غير صالح أو أُوقف.");
  if (quote.status === "accepted") return { ok: true };
  if (quote.status === "rejected") return fail("هذا العرض لم يعد متاحاً.");
  if (quote.validUntil && quote.validUntil < todayISO()) return fail("انتهت صلاحية هذا العرض. تواصل معنا لتحديثه.");

  await convertQuoteToProject(db, quote, { name: parsed.data.name, note: parsed.data.note });
  await audit(
    { id: null, name: `${parsed.data.name} (العميل)` },
    { action: "status", entity: "quote", entityId: quote.id, summary: `قبِل العميل العرض ${quote.number} من الرابط`, amount: quote.price },
  );
  revalidatePath("/", "layout");
  return { ok: true, message: "تم. وصلنا قبولك وسنتواصل معك لبدء العمل." };
}
