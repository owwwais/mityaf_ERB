import { date, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id } from "../../db/columns";
import { users } from "../core/schema";

export type Priority = { text: string; ownerId: string | null; done: boolean };

/** محضر الاجتماع الأسبوعي (45 دقيقة): الأرقام تُحسب تلقائياً، وهنا ما يكتبه الشريكان. */
export const weeklyReviews = pgTable("weekly_reviews", {
  id: id(),
  /** بداية الأسبوع (الأحد). أسبوع واحد = محضر واحد. */
  weekStart: date({ mode: "string" }).notNull().unique(),
  done: text().notNull().default(""),
  blockers: text().notNull().default(""),
  /** سطر لكل قرار. */
  decisions: text().notNull().default(""),
  priorities: jsonb().$type<Priority[]>().notNull().default([]),
  notes: text().notNull().default(""),
  createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type WeeklyReview = typeof weeklyReviews.$inferSelect;
