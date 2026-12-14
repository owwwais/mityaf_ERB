// استقبال العملاء المحتملين من خارج النظام (بلا جلسة مستخدم).
// وحدة خادم عادية، لا "use server": لا تُستدعى من المتصفح، فقط من مسار /api/leads بعد التحقق من السر.

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { clientActivities, clients } from "@/db/schema";
import { todayISO } from "@/lib/format";
import { audit } from "../core/audit";
import { phoneKey } from "./import";
import type { Lead } from "./leads";

const ACTOR = { id: null, name: "نموذج الموقع" };
const NEXT_STEP = "الرد على طلب الموقع";

/** يضيف العميل، أو يسجل الطلب في خط عميل موجود (بنفس البريد أو الجوال) دون تكراره. */
export async function receiveLead(lead: Lead): Promise<{ id: string; duplicate: boolean }> {
  const db = await getDb();
  const today = todayISO();
  const message = [lead.interest && `مهتم بـ: ${lead.interest}`, lead.need].filter(Boolean).join("\n");
  const existing = await db.select({ id: clients.id, name: clients.name, email: clients.email, phone: clients.phone }).from(clients);
  const phone = phoneKey(lead.phone);
  const match = existing.find((e) => (lead.email !== "" && e.email.trim().toLowerCase() === lead.email) || (phone !== "" && phoneKey(e.phone) === phone));

  if (match) {
    await db.transaction(async (tx) => {
      await tx.insert(clientActivities).values({ clientId: match.id, kind: "note", date: today, summary: `طلب جديد من نموذج الموقع${message ? `:\n${message}` : "."}` });
      await tx.update(clients).set({ nextStep: NEXT_STEP, followUpDate: today }).where(eq(clients.id, match.id));
    });
    await audit(ACTOR, { action: "update", entity: "client", entityId: match.id, summary: `وصل طلب جديد من «${match.name}» عبر نموذج الموقع` });
    return { id: match.id, duplicate: true };
  }

  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(clients)
      .values({
        name: lead.name,
        contactName: lead.contactName === lead.name ? "" : lead.contactName,
        phone: lead.phone,
        email: lead.email,
        sector: lead.sector,
        interest: lead.interest,
        need: lead.need.slice(0, 1000),
        source: "website",
        stage: "new",
        nextStep: NEXT_STEP,
        followUpDate: today,
      })
      .returning({ id: clients.id });
    if (lead.need) await tx.insert(clientActivities).values({ clientId: row.id, kind: "note", date: today, summary: `رسالة نموذج الموقع:\n${message}` });
    return row.id;
  });
  await audit(ACTOR, { action: "create", entity: "client", entityId: id, summary: `عميل محتمل جديد من نموذج الموقع: «${lead.name}»` });
  return { id, duplicate: false };
}
