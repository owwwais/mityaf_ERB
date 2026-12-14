// تحويل العرض إلى مشروع. وحدة خادم عادية (ليست "use server") عمداً:
// لا تُستدعى من المتصفح مباشرة، والمستدعي مسؤول عن التحقق من الصلاحية.

import { eq } from "drizzle-orm";
import type { DB } from "@/db";
import { clients, installments, projects, quotes, type Quote } from "@/db/schema";
import { addDays, todayISO } from "@/lib/format";
import { defaultSchedule } from "../projects/installments";

export async function convertQuoteToProject(db: DB, quote: Quote, acceptance?: { name: string; note: string }): Promise<string> {
  const [linked] = await db.select({ id: projects.id }).from(projects).where(eq(projects.quoteId, quote.id)).limit(1);
  if (linked) return linked.id;

  const today = todayISO();
  const weeks = quote.result.deliveryWeeks;
  return db.transaction(async (tx) => {
    const [project] = await tx
      .insert(projects)
      .values({
        name: quote.title,
        clientId: quote.clientId,
        quoteId: quote.id,
        type: quote.inputs.projectType,
        billing: quote.inputs.billing,
        finderId: quote.inputs.finderId,
        executorId: quote.inputs.executorId,
        status: "active",
        price: quote.price,
        estimatedHours: quote.totalHours,
        startDate: today,
        dueDate: weeks ? addDays(today, Math.ceil(weeks) * 7) : null,
        notes: acceptance ? `قبِله العميل من رابط العرض باسم «${acceptance.name}».${acceptance.note ? `\nملاحظته: ${acceptance.note}` : ""}` : "",
      })
      .returning({ id: projects.id });
    if (quote.inputs.billing === "one_time") {
      const rows = defaultSchedule({ price: quote.price, downPaymentPct: quote.inputs.downPaymentPct, startDate: today });
      if (rows.length) await tx.insert(installments).values(rows.map((r, sort) => ({ ...r, projectId: project.id, sort })));
    }
    await tx
      .update(quotes)
      .set({
        status: "accepted",
        updatedAt: new Date(),
        ...(acceptance ? { acceptedAt: new Date(), acceptedByName: acceptance.name, acceptedNote: acceptance.note } : {}),
      })
      .where(eq(quotes.id, quote.id));
    if (quote.clientId) await tx.update(clients).set({ stage: "won" }).where(eq(clients.id, quote.clientId));
    return project.id;
  });
}
