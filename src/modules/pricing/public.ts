// الاستثناء الوحيد من قاعدة «كل استعلام يبدأ بـ requireUser»: صفحة العرض العامة.
// الوصول بالرمز العشوائي وحده، ولا يخرج من هنا إلا ما يحتاجه العميل.

import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { clients, quotes, services, settings } from "@/db/schema";

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/;

export async function getQuoteByToken(token: string) {
  if (!TOKEN_PATTERN.test(token)) return null;
  const db = await getDb();
  const [row] = await db
    .select({
      quote: quotes,
      clientName: clients.name,
      clientContact: clients.contactName,
      serviceName: services.name,
      serviceKind: services.kind,
    })
    .from(quotes)
    .leftJoin(clients, eq(quotes.clientId, clients.id))
    .leftJoin(services, eq(quotes.serviceId, services.id))
    .where(eq(quotes.shareToken, token))
    .limit(1);
  return row ?? null;
}

/** إعدادات تظهر في نسخة العميل فقط: الاسم والضريبة والشروط. */
export async function getPublicSettings() {
  const db = await getDb();
  const [row] = await db
    .select({ companyName: settings.companyName, vatEnabled: settings.vatEnabled, vatPct: settings.vatPct, quoteTerms: settings.quoteTerms })
    .from(settings)
    .where(eq(settings.id, 1))
    .limit(1);
  return row ?? { companyName: "مطياف", vatEnabled: false, vatPct: 15, quoteTerms: "" };
}
