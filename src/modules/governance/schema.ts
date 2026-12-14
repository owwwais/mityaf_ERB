import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, money } from "../../db/columns";
import { users } from "../core/schema";
import type { ApprovalKind, ApprovalReason, ApprovalStatus } from "./rules";

/**
 * طلبات موافقة الشريك الآخر. السجل المعني (عرض أو مصروف) يُشار إليه بـ kind + entityId
 * بلا مفتاح أجنبي، لأن النوع يتعدد؛ الاستعلامات تتجاهل طلباً حُذف سجله.
 */
export const approvals = pgTable(
  "approvals",
  {
    id: id(),
    kind: text().$type<ApprovalKind>().notNull(),
    entityId: uuid().notNull(),
    reasons: jsonb().$type<ApprovalReason[]>().notNull().default([]),
    summary: text().notNull(),
    amount: money().notNull().default(0),
    /** بصمة ما طُلبت الموافقة عليه (السعر والهامش، أو المبلغ). تغيّر السجل بعدها يُسقط الموافقة. */
    fingerprint: text().notNull(),
    status: text().$type<ApprovalStatus>().notNull().default("pending"),
    requestNote: text().notNull().default(""),
    requestedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    decidedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp({ withTimezone: true }),
    decisionNote: text().notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("approvals_entity_idx").on(t.kind, t.entityId), index("approvals_status_idx").on(t.status)],
);

export type Approval = typeof approvals.$inferSelect;
