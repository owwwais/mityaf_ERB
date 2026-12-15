import { boolean, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createdAt, id, money } from "../../db/columns";
import { users } from "../core/schema";
import { clients } from "../crm/schema";
import { payments } from "../finance/schema";
import { projects } from "../projects/schema";
import type { InvoiceKind, InvoiceLine } from "./invoice";

/** البائع أو المشتري كما طُبع في الفاتورة لحظة إصدارها. */
export type InvoiceParty = { name: string; vatNumber: string; crNumber: string; address: string };

/**
 * الفواتير والإشعارات الدائنة. لا تُعدَّل ولا تُحذف بعد الإصدار، كما تشترط المرحلة الأولى للفوترة الإلكترونية:
 * تُصحَّح الفاتورة بإشعار دائن يلغيها ثم فاتورة جديدة. كل ما يُطبع فيها محفوظ كما صدر، فلا يغيّره تعديل لاحق
 * على العميل أو الإعدادات.
 */
export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    /** تسلسل واحد متصل للفواتير والإشعارات الدائنة. */
    sequence: integer().notNull().unique(),
    kind: text().$type<InvoiceKind>().notNull().default("invoice"),
    issuedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** تاريخ التوريد: يوم استلام الدفعة أو تقديم الخدمة. */
    supplyDate: date({ mode: "string" }).notNull(),
    /** صدرت والبائع مسجّل في ضريبة القيمة المضافة. */
    taxable: boolean().notNull(),
    seller: jsonb().$type<InvoiceParty>().notNull(),
    buyer: jsonb().$type<InvoiceParty>().notNull(),
    lines: jsonb().$type<InvoiceLine[]>().notNull(),
    subtotal: money().notNull(),
    vatTotal: money().notNull(),
    total: money().notNull(),
    /** حمولة رمز الاستجابة السريعة كما صدرت. فارغ لغير المسجّل. */
    qr: text().notNull().default(""),
    paymentId: uuid().references(() => payments.id, { onDelete: "set null" }),
    projectId: uuid().references(() => projects.id, { onDelete: "set null" }),
    clientId: uuid().references(() => clients.id, { onDelete: "set null" }),
    /** للإشعار الدائن: الفاتورة التي يلغيها. إشعار واحد لكل فاتورة. */
    refInvoiceId: uuid().references((): AnyPgColumn => invoices.id, { onDelete: "restrict" }),
    reason: text().notNull().default(""),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("invoices_payment_idx").on(t.paymentId), index("invoices_client_idx").on(t.clientId), uniqueIndex("invoices_ref_idx").on(t.refInvoiceId)],
);

export type Invoice = typeof invoices.$inferSelect;
