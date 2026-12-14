import { boolean, date, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, money } from "../../db/columns";
import { users } from "../core/schema";
import type { GoalMetric } from "./goals";

/** أهداف مراحل الخطة. المقياس التلقائي يُقرأ من البيانات؛ اليدوي يُحدَّث بالرقم؛ الإنجاز يُعلَّم. */
export const goals = pgTable("goals", {
  id: id(),
  phase: integer().notNull().default(1),
  title: text().notNull(),
  metric: text().$type<GoalMetric>().notNull().default("manual"),
  /** فارغ للإنجاز (تم / لم يتم). */
  target: money(),
  /** قيمة الهدف اليدوي. */
  current: money().notNull().default(0),
  done: boolean().notNull().default(false),
  doneAt: date({ mode: "string" }),
  dueDate: date({ mode: "string" }),
  sort: integer().notNull().default(0),
  notes: text().notNull().default(""),
  createdAt: createdAt(),
});

/** قرار الشريكين في كل فرضية. الفرضيات نفسها ثابتة في الكود وتُقاس من البيانات. */
export const hypothesisNotes = pgTable("hypothesis_notes", {
  key: text().primaryKey(),
  decision: text().notNull().default(""),
  updatedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type Goal = typeof goals.$inferSelect;
