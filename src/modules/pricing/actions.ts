"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { eq, like } from "drizzle-orm";
import { z } from "zod";
import { getDb, type DB, type Tx } from "@/db";
import { clients, quotes, services } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import { fail, invalid, type ActionResult } from "@/lib/validation";
import { AiError } from "../ai/client";
import { analyzeScope, type ScopeAnalysis } from "../ai/scope";
import { convertQuoteToProject } from "./convert";
import { computeQuote } from "./engine";
import { getPricingContext } from "./queries";
import { actorOf, audit } from "../core/audit";

const refresh = () => revalidatePath("/", "layout");

const id = z.uuid().nullable();
const amount = z.number().min(0).max(100_000_000);

const quotePayloadSchema = z.object({
  title: z.string().trim().min(1, "عنوان العرض مطلوب").max(200),
  clientId: id,
  serviceId: id,
  validUntil: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  scopeIncluded: z.string().trim().max(4000),
  scopeExcluded: z.string().trim().max(4000),
  notes: z.string().trim().max(4000),
  inputs: z.object({
    billing: z.enum(["one_time", "monthly"]),
    projectType: z.enum(["joint", "individual"]),
    finderId: id,
    executorId: id,
    items: z
      .array(
        z.object({
          title: z.string().trim().max(200),
          hours: z.number().min(0).max(10_000),
          partnerId: id,
          acceptance: z.string().trim().max(500).optional(),
        }),
      )
      .max(100),
    directCosts: z.array(z.object({ title: z.string().trim().max(200), amount })).max(100),
    riskPct: z.number().min(0).max(200),
    marginPct: z.number().min(0).max(90),
    urgencyPct: z.number().min(0).max(200),
    loadPct: z.number().min(0).max(200),
    discountPct: z.number().min(0).max(100),
    productValue: amount,
    downPaymentPct: z.number().min(0).max(100),
    manualPrice: amount.nullable(),
    showItemPrices: z.boolean().optional(),
  }),
});

export type QuotePayload = z.infer<typeof quotePayloadSchema>;

async function nextQuoteNumber(db: DB | Tx): Promise<string> {
  const prefix = `Q-${todayISO().slice(0, 4)}-`;
  const rows = await db.select({ number: quotes.number }).from(quotes).where(like(quotes.number, `${prefix}%`));
  const last = rows.reduce((max, r) => Math.max(max, Number(r.number.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(last + 1).padStart(3, "0")}`;
}

/** يحفظ العرض. السعر يُعاد حسابه على الخادم بالمحرك نفسه ولا يُؤخذ من المتصفح. */
export async function saveQuote(quoteId: string | null, payload: QuotePayload): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = quotePayloadSchema.safeParse(payload);
  if (!parsed.success) return invalid(parsed.error);
  const data = parsed.data;

  const inputs = {
    ...data.inputs,
    items: data.inputs.items.filter((i) => i.title || i.hours > 0 || i.acceptance),
    directCosts: data.inputs.directCosts.filter((c) => c.title || c.amount > 0),
  };
  if (inputs.projectType === "individual" && !inputs.executorId) return fail("المشروع الفردي يحتاج منفّذاً.");

  const { model, rules, workload } = await getPricingContext();
  const result = computeQuote(inputs, model, rules, workload);
  const values = {
    title: data.title,
    clientId: data.clientId,
    serviceId: data.serviceId,
    validUntil: data.validUntil,
    scopeIncluded: data.scopeIncluded,
    scopeExcluded: data.scopeExcluded,
    notes: data.notes,
    inputs,
    result,
    price: result.finalPrice,
    totalHours: result.baseHours,
    totalCost: result.totalCost,
    marginPct: result.marginPct,
  };

  const db = await getDb();
  let savedId = quoteId;
  if (quoteId) {
    const [existing] = await db.select({ status: quotes.status }).from(quotes).where(eq(quotes.id, quoteId)).limit(1);
    if (!existing) return fail("العرض غير موجود.");
    if (existing.status === "accepted") return fail("العرض مقبول ومُحوَّل إلى مشروع؛ أنشئ عرضاً جديداً للتعديل.");
    await db
      .update(quotes)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(quotes.id, quoteId));
  } else {
    savedId = await db.transaction(async (tx) => {
      const number = await nextQuoteNumber(tx);
      const [row] = await tx
        .insert(quotes)
        .values({ ...values, number, createdBy: user.id })
        .returning({ id: quotes.id });
      return row.id;
    });
  }
  await audit(actorOf(user), { action: quoteId ? "update" : "create", entity: "quote", entityId: savedId, summary: `${quoteId ? "عدّل" : "أنشأ"} عرض السعر «${data.title}» بهامش ${Math.round(result.marginPct)}٪`, amount: result.finalPrice });
  refresh();
  return { ok: true, id: savedId ?? undefined };
}

const QUOTE_STATUS_LABEL = { draft: "مسودة", sent: "مُرسل", rejected: "مرفوض" } as const;

export async function setQuoteStatus(quoteId: string, status: "draft" | "sent" | "rejected"): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [quote] = await db.select().from(quotes).where(eq(quotes.id, quoteId)).limit(1);
  if (!quote) return fail("العرض غير موجود.");
  if (quote.status === "accepted") return fail("العرض مقبول ومُحوَّل إلى مشروع.");
  await db.transaction(async (tx) => {
    await tx
      .update(quotes)
      .set({ status, updatedAt: new Date(), ...(status === "sent" && !quote.sentAt ? { sentAt: new Date() } : {}) })
      .where(eq(quotes.id, quoteId));
    // مرحلة العميل تتبع العرض.
    if (quote.clientId && status !== "draft") {
      await tx
        .update(clients)
        .set({ stage: status === "sent" ? "proposal" : "lost" })
        .where(eq(clients.id, quote.clientId));
    }
  });
  await audit(actorOf(user), { action: "status", entity: "quote", entityId: quoteId, summary: `نقل العرض ${quote.number} إلى «${QUOTE_STATUS_LABEL[status]}»`, amount: quote.price });
  refresh();
  return { ok: true };
}

/** قبول العرض: ينشئ مشروعاً بسعره وساعاته وجدول دفعاته، وينقل العميل إلى «فاز». */
export async function acceptQuote(quoteId: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [quote] = await db.select().from(quotes).where(eq(quotes.id, quoteId)).limit(1);
  if (!quote) return fail("العرض غير موجود.");
  const projectId = await convertQuoteToProject(db, quote);
  if (quote.status !== "accepted") {
    await audit(actorOf(user), { action: "status", entity: "quote", entityId: quoteId, summary: `سجّل قبول العرض ${quote.number} وحوّله إلى مشروع`, amount: quote.price });
  }
  refresh();
  return { ok: true, id: projectId };
}

// ───────────────────────── رابط العميل ─────────────────────────

/** ينشئ رابطاً عاماً للعرض (أو يعيد القائم)، ويعلّمه مُرسلاً. */
export async function createShareLink(quoteId: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [quote] = await db.select().from(quotes).where(eq(quotes.id, quoteId)).limit(1);
  if (!quote) return fail("العرض غير موجود.");
  if (quote.status === "rejected") return fail("العرض مرفوض؛ أعده إلى مسودة أولاً.");
  if (!quote.shareToken) {
    await db
      .update(quotes)
      .set({
        shareToken: randomBytes(24).toString("base64url"),
        status: quote.status === "draft" ? "sent" : quote.status,
        sentAt: quote.sentAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(eq(quotes.id, quoteId));
    if (quote.clientId && quote.status === "draft") await db.update(clients).set({ stage: "proposal" }).where(eq(clients.id, quote.clientId));
    await audit(actorOf(user), { action: "update", entity: "quote", entityId: quoteId, summary: `أنشأ رابط العميل للعرض ${quote.number}` });
  }
  refresh();
  return { ok: true };
}

/** يوقف الرابط: من يملكه لا يعود يرى العرض. */
export async function revokeShareLink(quoteId: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [row] = await db.update(quotes).set({ shareToken: null, updatedAt: new Date() }).where(eq(quotes.id, quoteId)).returning({ number: quotes.number });
  if (row) await audit(actorOf(user), { action: "update", entity: "quote", entityId: quoteId, summary: `أوقف رابط العميل للعرض ${row.number}` });
  refresh();
  return { ok: true };
}

export async function deleteQuote(quoteId: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [row] = await db.delete(quotes).where(eq(quotes.id, quoteId)).returning({ number: quotes.number, title: quotes.title, price: quotes.price });
  if (row) await audit(actorOf(user), { action: "delete", entity: "quote", entityId: quoteId, summary: `حذف العرض ${row.number} «${row.title}»`, amount: row.price });
  refresh();
  return { ok: true };
}

// ───────────────────────── محلل النطاق ─────────────────────────

/** يحوّل ملاحظات جلسة التشخيص إلى بنود وساعات ومعايير قبول وأسئلة، ليراجعها الشريكان قبل التطبيق. */
export async function analyzeScopeAction(notes: string, serviceId: string | null): Promise<{ ok: true; analysis: ScopeAnalysis } | { ok: false; message: string }> {
  await requireUser();
  const text = typeof notes === "string" ? notes.trim() : "";
  if (text.length < 40) return { ok: false, message: "الصق ملاحظات أوفى: سطرين على الأقل عمّا قاله العميل." };
  if (text.length > 20_000) return { ok: false, message: "الملاحظات أطول من 20 ألف حرف. اختصرها أو قسّمها." };
  const db = await getDb();
  const catalog = await db.select({ id: services.id, name: services.name, kind: services.kind, typicalHours: services.typicalHours, active: services.active }).from(services);
  const list = catalog
    .filter((x) => x.active)
    .map((x) => `${x.name}${x.kind === "product" ? " (منصة جاهزة)" : ""}${x.typicalHours > 0 ? ` — عادةً ${x.typicalHours} ساعة` : ""}`);
  try {
    const analysis = await analyzeScope(text, { services: list, serviceName: catalog.find((x) => x.id === serviceId)?.name ?? null });
    return { ok: true, analysis };
  } catch (error) {
    return { ok: false, message: error instanceof AiError ? error.message : "تعذّر تحليل الملاحظات. حاول مرة أخرى." };
  }
}
