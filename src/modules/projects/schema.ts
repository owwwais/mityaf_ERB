import { boolean, date, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, hours, id, money } from "../../db/columns";
import { partners } from "../core/schema";
import { clients } from "../crm/schema";
import { quotes } from "../pricing/schema";

export const projects = pgTable("projects", {
  id: id(),
  name: text().notNull(),
  clientId: uuid().references(() => clients.id, { onDelete: "set null" }),
  quoteId: uuid().references(() => quotes.id, { onDelete: "set null" }),
  /** مشترك: يُقسم الصافي بحصص الشركاء. فردي: جالب + منفّذ + الشركة. */
  type: text().$type<"joint" | "individual">().notNull().default("joint"),
  billing: text().$type<"one_time" | "monthly">().notNull().default("one_time"),
  finderId: uuid().references(() => partners.id, { onDelete: "set null" }),
  executorId: uuid().references(() => partners.id, { onDelete: "set null" }),
  status: text().notNull().default("active"),
  price: money().notNull().default(0),
  estimatedHours: hours().notNull().default(0),
  startDate: date({ mode: "string" }),
  dueDate: date({ mode: "string" }),
  /** تاريخ التسليم الفعلي: يُملأ عند تعليم المشروع مُسلَّماً، ويُقارن بموعد التسليم. */
  deliveredAt: date({ mode: "string" }),
  /** مبني على منتج جاهز لدينا: يقارَن بمثيله من الصفر في لوحة الفرضيات. */
  basedOnProduct: boolean().notNull().default(false),
  notes: text().notNull().default(""),
  createdAt: createdAt(),
});

export const timeLogs = pgTable(
  "time_logs",
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    partnerId: uuid()
      .notNull()
      .references(() => partners.id, { onDelete: "restrict" }),
    date: date({ mode: "string" }).notNull(),
    hours: hours().notNull(),
    note: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("time_logs_project_idx").on(t.projectId), index("time_logs_date_idx").on(t.date)],
);

/** أقساط المشروع. تاريخ فارغ = «عند التسليم» ويُستحق في موعد تسليم المشروع. */
export const installments = pgTable(
  "installments",
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text().notNull(),
    amount: money().notNull(),
    dueDate: date({ mode: "string" }),
    sort: integer().notNull().default(0),
    notes: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("installments_project_idx").on(t.projectId)],
);

export type Project = typeof projects.$inferSelect;
export type Installment = typeof installments.$inferSelect;
export type TimeLog = typeof timeLogs.$inferSelect;
