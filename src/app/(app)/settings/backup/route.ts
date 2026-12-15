import { getCurrentUser } from "@/lib/auth";
import { todayISO } from "@/lib/format";
import { actorOf, audit } from "@/modules/core/audit";
import { getSettings } from "@/modules/core/queries";
import { buildBackup } from "@/modules/documents/backup";

export const dynamic = "force-dynamic";

/** تنزيل نسخة احتياطية كاملة بصيغة Excel. للمدير فقط، ويُسجَّل في سجل النشاط. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("سجّل الدخول أولاً.", { status: 401 });
  if (user.role !== "admin") return new Response("النسخة الاحتياطية للمدير فقط.", { status: 403 });
  const settings = await getSettings();
  const backup = await buildBackup({ companyName: settings.companyName, by: user.name, at: new Date() });
  await audit(actorOf(user), { action: "export", entity: "backup", summary: `نزّل نسخة احتياطية كاملة (${backup.tables} جدولاً، ${backup.rows} سجلاً)` });
  return new Response(Buffer.from(backup.bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="mityaf-backup-${todayISO()}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
