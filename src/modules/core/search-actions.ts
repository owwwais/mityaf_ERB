"use server";

import { desc, eq, ilike, or, sql, type SQL, type AnyColumn } from "drizzle-orm";
import { getDb } from "@/db";
import { clients, expenses, projects, quotes } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { PG_ARABIC_FROM, PG_ARABIC_TO, normalizeArabic } from "@/lib/arabic";
import { money } from "@/lib/format";
import { stageMeta } from "@/modules/crm/constants";

export type SearchHit = { id: string; group: "clients" | "projects" | "quotes" | "expenses"; title: string; meta: string; href: string };

const PER_GROUP = 5;

/** يطابق العمود بعد توحيد الهمزات والتاء المربوطة في الطرفين، فـ«اسامة» تجد «أسامة». */
function matches(col: AnyColumn, pattern: string): SQL {
  return sql`translate(lower(${col}), ${PG_ARABIC_FROM}, ${PG_ARABIC_TO}) like ${pattern}`;
}

/** البحث الشامل في لوحة الأوامر (Ctrl+K): العملاء والمشاريع والعروض والمصروفات. */
export async function searchEverything(query: string): Promise<SearchHit[]> {
  await requireUser();
  const q = normalizeArabic(String(query ?? "").trim()).slice(0, 80);
  if (q.length < 2) return [];
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const db = await getDb();

  const [cs, ps, qs, es] = await Promise.all([
    db
      .select({ id: clients.id, name: clients.name, contactName: clients.contactName, stage: clients.stage, sector: clients.sector })
      .from(clients)
      .where(or(matches(clients.name, pattern), matches(clients.contactName, pattern), ilike(clients.phone, pattern), ilike(clients.email, pattern)))
      .orderBy(desc(clients.createdAt))
      .limit(PER_GROUP),
    db
      .select({ id: projects.id, name: projects.name, clientName: clients.name, status: projects.status })
      .from(projects)
      .leftJoin(clients, eq(projects.clientId, clients.id))
      .where(or(matches(projects.name, pattern), matches(clients.name, pattern)))
      .orderBy(desc(projects.createdAt))
      .limit(PER_GROUP),
    db
      .select({ id: quotes.id, number: quotes.number, title: quotes.title, price: quotes.price, clientName: clients.name })
      .from(quotes)
      .leftJoin(clients, eq(quotes.clientId, clients.id))
      .where(or(matches(quotes.title, pattern), ilike(quotes.number, pattern), matches(clients.name, pattern)))
      .orderBy(desc(quotes.createdAt))
      .limit(PER_GROUP),
    db
      .select({ id: expenses.id, description: expenses.description, vendor: expenses.vendor, amount: expenses.amount, date: expenses.date })
      .from(expenses)
      .where(or(matches(expenses.description, pattern), matches(expenses.vendor, pattern), matches(expenses.notes, pattern)))
      .orderBy(desc(expenses.date), desc(expenses.createdAt))
      .limit(PER_GROUP),
  ]);

  return [
    ...cs.map((c) => ({
      id: c.id,
      group: "clients" as const,
      title: c.name,
      meta: [stageMeta(c.stage).label, c.contactName, c.sector].filter(Boolean).join(" · "),
      href: `/clients#client-${c.id}`,
    })),
    ...ps.map((p) => ({ id: p.id, group: "projects" as const, title: p.name, meta: p.clientName ?? "بلا عميل", href: `/projects/${p.id}` })),
    ...qs.map((x) => ({
      id: x.id,
      group: "quotes" as const,
      title: x.title,
      meta: [x.number, x.clientName, money(x.price)].filter(Boolean).join(" · "),
      href: `/pricing/${x.id}`,
    })),
    ...es.map((e) => ({
      id: e.id,
      group: "expenses" as const,
      title: e.description,
      meta: [money(e.amount), e.vendor, e.date].filter(Boolean).join(" · "),
      href: `/expenses?month=${e.date.slice(0, 7)}#expense-${e.id}`,
    })),
  ];
}
