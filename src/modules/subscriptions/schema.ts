import { date, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, money } from "../../db/columns";
import { clients } from "../crm/schema";
import { services } from "../pricing/schema";
import { projects } from "../projects/schema";
import type { Cycle, SubscriptionStatus } from "./billing";

/**
 * اشتراك متكرر: منصة من منتجاتنا، أو باقة الشريك التقني.
 * المدفوع منه يُحسب من الدفعات المرتبطة به، فلا يُخزَّن «مدفوع حتى» يدوياً.
 */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    clientId: uuid().references(() => clients.id, { onDelete: "set null" }),
    serviceId: uuid().references(() => services.id, { onDelete: "set null" }),
    /** اختياري: باقة شهرية تُنفَّذ كمشروع (ساعات وتوزيع أرباح). */
    projectId: uuid().references(() => projects.id, { onDelete: "set null" }),
    plan: text().notNull().default(""),
    amount: money().notNull(),
    cycle: text().$type<Cycle>().notNull().default("monthly"),
    status: text().$type<SubscriptionStatus>().notNull().default("active"),
    /** أول موعد فوترة. */
    startDate: date({ mode: "string" }).notNull(),
    endedAt: date({ mode: "string" }),
    notes: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("subscriptions_client_idx").on(t.clientId)],
);

export type Subscription = typeof subscriptions.$inferSelect;
