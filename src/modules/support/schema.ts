import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id } from "../../db/columns";
import { partners, users } from "../core/schema";
import { clients } from "../crm/schema";
import { projects } from "../projects/schema";
import type { Priority, TicketStatus } from "./sla";

/**
 * طلبات الدعم من العملاء. مهلة الحل تُحسب من الأولوية (الإعدادات ← slaHours)،
 * وتتوقف ساعتها ما دام الطلب «بانتظار العميل».
 */
export const tickets = pgTable(
  "tickets",
  {
    id: id(),
    title: text().notNull(),
    details: text().notNull().default(""),
    clientId: uuid().references(() => clients.id, { onDelete: "set null" }),
    projectId: uuid().references(() => projects.id, { onDelete: "set null" }),
    priority: text().$type<Priority>().notNull().default("normal"),
    status: text().$type<TicketStatus>().notNull().default("open"),
    channel: text().notNull().default("whatsapp"),
    assigneeId: uuid().references(() => partners.id, { onDelete: "set null" }),
    openedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    firstResponseAt: timestamp({ withTimezone: true }),
    resolvedAt: timestamp({ withTimezone: true }),
    /** بداية الانتظار الحالي للعميل، ومجموع ما انتُظر قبله (بالدقائق): يُضافان إلى المهلة. */
    waitingSince: timestamp({ withTimezone: true }),
    waitedMinutes: integer().notNull().default(0),
    resolution: text().notNull().default(""),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("tickets_status_idx").on(t.status), index("tickets_client_idx").on(t.clientId)],
);

export type Ticket = typeof tickets.$inferSelect;
