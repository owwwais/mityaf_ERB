"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { tickets } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { fail, formObject, invalid, zChoice, zOptionalId, zRequiredText, zText, type ActionResult } from "@/lib/validation";
import { actorOf, audit } from "../core/audit";
import { CHANNEL_KEYS, PRIORITIES, PRIORITY_KEYS, TICKET_STATUSES, TICKET_STATUS_KEYS, transition } from "./sla";

const ticketSchema = z.object({
  title: zRequiredText("الطلب", 200),
  details: zText(4000),
  clientId: zOptionalId,
  projectId: zOptionalId,
  priority: zChoice(PRIORITY_KEYS, "الأولوية"),
  channel: zChoice(CHANNEL_KEYS, "القناة"),
  assigneeId: zOptionalId,
  resolution: zText(2000),
});

function refresh() {
  revalidatePath("/", "layout");
}

export async function saveTicket(id: string | null, formData: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = ticketSchema.safeParse(formObject(formData));
  if (!parsed.success) return invalid(parsed.error);
  const db = await getDb();
  const v = parsed.data;
  let savedId = id;
  if (id) {
    const [row] = await db.update(tickets).set(v).where(eq(tickets.id, id)).returning({ id: tickets.id });
    if (!row) return fail("الطلب غير موجود.");
  } else {
    [{ id: savedId }] = await db
      .insert(tickets)
      .values({ ...v, createdBy: user.id })
      .returning({ id: tickets.id });
  }
  await audit(actorOf(user), {
    action: id ? "update" : "create",
    entity: "ticket",
    entityId: savedId,
    summary: id ? `عدّل طلب الدعم «${v.title}»` : `فتح طلب دعم «${v.title}» (${PRIORITIES[v.priority].label})`,
  });
  refresh();
  return { ok: true, id: savedId ?? undefined, message: id ? "حُفظ التعديل." : "فُتح الطلب، وبدأت مهلته." };
}

/** نقل الطلب بين الحالات مع حساب أول رد وإيقاف المهلة أثناء انتظار العميل. */
export async function setTicketStatus(id: string, status: string): Promise<ActionResult> {
  const user = await requireUser();
  const next = z.enum(TICKET_STATUS_KEYS).safeParse(status);
  if (!next.success) return fail("حالة غير معروفة.");
  const db = await getDb();
  const [t] = await db.select().from(tickets).where(eq(tickets.id, id)).limit(1);
  if (!t) return fail("الطلب غير موجود.");
  if (t.status === next.data) return { ok: true };
  await db.update(tickets).set(transition(t, next.data, new Date())).where(eq(tickets.id, id));
  await audit(actorOf(user), { action: "status", entity: "ticket", entityId: id, summary: `نقل طلب الدعم «${t.title}» إلى «${TICKET_STATUSES[next.data].label}»` });
  refresh();
  return { ok: true, message: `«${t.title}»: ${TICKET_STATUSES[next.data].label}` };
}

export async function deleteTicket(id: string): Promise<ActionResult> {
  const user = await requireUser();
  const db = await getDb();
  const [row] = await db.delete(tickets).where(eq(tickets.id, id)).returning({ title: tickets.title });
  if (row) await audit(actorOf(user), { action: "delete", entity: "ticket", entityId: id, summary: `حذف طلب الدعم «${row.title}»` });
  refresh();
  return { ok: true };
}
