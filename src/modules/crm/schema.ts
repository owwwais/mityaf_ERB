import { boolean, date, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, money } from "../../db/columns";
import { partners, users } from "../core/schema";
import type { ActivityKind } from "./constants";

export const clients = pgTable("clients", {
  id: id(),
  name: text().notNull(),
  contactName: text().notNull().default(""),
  phone: text().notNull().default(""),
  email: text().notNull().default(""),
  sector: text().notNull().default(""),
  source: text().notNull().default("direct"),
  stage: text().notNull().default("new"),
  expectedValue: money().notNull().default(0),
  interest: text().notNull().default(""),
  need: text().notNull().default(""),
  nextStep: text().notNull().default(""),
  followUpDate: date({ mode: "string" }),
  notes: text().notNull().default(""),
  /** الشريك المسؤول عن متابعة العميل («المسؤول» في Notion). */
  ownerId: uuid().references(() => partners.id, { onDelete: "set null" }),
  // ── مقابلة الاكتشاف: تغذّي لوحة الفرضيات ──
  interviewedAt: date({ mode: "string" }),
  /** هل أكّد أن طريقته الحالية تكلفه وقتاً أو مالاً؟ فارغ = لم يُسأل. */
  painConfirmed: boolean(),
  /** هل يحتاج فاتورة ضريبية؟ فارغ = لم يُسأل. */
  needsTaxInvoice: boolean(),
  // ── للفاتورة الضريبية: تُطبع في خانة المشتري ──
  vatNumber: text().notNull().default(""),
  address: text().notNull().default(""),
  createdAt: createdAt(),
});

export type Client = typeof clients.$inferSelect;

/** سجل التواصل مع العميل: اتصال، واتساب، اجتماع، بريد، ملاحظة. يظهر في خطه الزمني. */
export const clientActivities = pgTable(
  "client_activities",
  {
    id: id(),
    clientId: uuid()
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    kind: text().$type<ActivityKind>().notNull().default("note"),
    date: date({ mode: "string" }).notNull(),
    summary: text().notNull(),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("client_activities_client_idx").on(t.clientId, t.date)],
);
