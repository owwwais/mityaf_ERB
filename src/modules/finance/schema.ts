import { boolean, date, index, integer, pgTable, serial, text, uuid } from "drizzle-orm/pg-core";
import { bytea, createdAt, fxRate, id, money } from "../../db/columns";
import { partners, users } from "../core/schema";
import { clients } from "../crm/schema";
import { installments, projects } from "../projects/schema";
import { subscriptions } from "../subscriptions/schema";

export const expenseCategories = pgTable("expense_categories", {
  id: id(),
  name: text().notNull().unique(),
  sort: integer().notNull().default(0),
  createdAt: createdAt(),
});

/** التكاليف التشغيلية المتكررة: أساس «التكاليف السنوية» في محرك التسعير. */
export const operatingCosts = pgTable("operating_costs", {
  id: id(),
  name: text().notNull(),
  categoryId: uuid().references(() => expenseCategories.id, { onDelete: "set null" }),
  amount: money().notNull(),
  cycle: text().$type<"monthly" | "quarterly" | "yearly">().notNull().default("monthly"),
  active: boolean().notNull().default(true),
  notes: text().notNull().default(""),
  createdAt: createdAt(),
});

export const expenses = pgTable(
  "expenses",
  {
    id: id(),
    date: date({ mode: "string" }).notNull(),
    /** دائماً بالريال: هو ما تقرؤه التقارير والتسوية والتسعير. */
    amount: money().notNull(),
    /** عملة الفاتورة الأصلية. غير الريال يحفظ مبلغها وسعر الصرف المستخدم للرجوع إليهما. */
    currency: text().notNull().default("SAR"),
    originalAmount: money(),
    fxRate: fxRate(),
    categoryId: uuid().references(() => expenseCategories.id, { onDelete: "set null" }),
    description: text().notNull(),
    vendor: text().notNull().default(""),
    /** فارغ = مصروف تشغيلي عام. غير فارغ = تكلفة مباشرة على المشروع. */
    projectId: uuid().references(() => projects.id, { onDelete: "set null" }),
    /** فارغ = دُفع من خزينة الشركة. غير فارغ = دفعه الشريك من جيبه. */
    paidBy: uuid().references(() => partners.id, { onDelete: "set null" }),
    method: text().notNull().default("transfer"),
    operatingCostId: uuid().references(() => operatingCosts.id, { onDelete: "set null" }),
    notes: text().notNull().default(""),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("expenses_date_idx").on(t.date), index("expenses_project_idx").on(t.projectId)],
);

/** المقبوضات (أساس نقدي): كل مبلغ دخل فعلاً. */
export const payments = pgTable(
  "payments",
  {
    id: id(),
    date: date({ mode: "string" }).notNull(),
    amount: money().notNull(),
    projectId: uuid().references(() => projects.id, { onDelete: "set null" }),
    clientId: uuid().references(() => clients.id, { onDelete: "set null" }),
    kind: text().notNull().default("down_payment"),
    /** القسط الذي تسدده الدفعة. فارغ = تملأ أقدم قسط غير مدفوع. */
    installmentId: uuid().references(() => installments.id, { onDelete: "set null" }),
    /** الاشتراك الذي تجدده الدفعة. */
    subscriptionId: uuid().references(() => subscriptions.id, { onDelete: "set null" }),
    /** فارغ = دخل حساب الشركة. غير فارغ = استلمه الشريك في حسابه الشخصي. */
    receivedBy: uuid().references(() => partners.id, { onDelete: "set null" }),
    method: text().notNull().default("transfer"),
    notes: text().notNull().default(""),
    /** رقم سند القبض: تسلسل يُعطى عند التسجيل ولا يتغيّر، ويُحفظ عند التراجع عن الحذف. */
    receiptNo: serial(),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("payments_date_idx").on(t.date), index("payments_project_idx").on(t.projectId)],
);

/** تحويلات التسوية بين الشركاء والخزينة. فارغ = الخزينة. */
export const transfers = pgTable("transfers", {
  id: id(),
  date: date({ mode: "string" }).notNull(),
  amount: money().notNull(),
  fromPartnerId: uuid().references(() => partners.id, { onDelete: "set null" }),
  toPartnerId: uuid().references(() => partners.id, { onDelete: "set null" }),
  notes: text().notNull().default(""),
  createdAt: createdAt(),
});

/**
 * مساهمات المؤسسين المسجّلة يدوياً: مال دُفع كرأس مال، أو أصل أُدخل للشركة (منتج مبني، نطاق، جهاز).
 * الوقت لا يُسجَّل هنا: يُحسب من سجل الساعات.
 */
export const contributions = pgTable(
  "contributions",
  {
    id: id(),
    partnerId: uuid()
      .notNull()
      .references(() => partners.id, { onDelete: "cascade" }),
    kind: text().$type<"cash" | "asset" | "other">().notNull().default("cash"),
    title: text().notNull(),
    value: money().notNull(),
    date: date({ mode: "string" }).notNull(),
    notes: text().notNull().default(""),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("contributions_partner_idx").on(t.partnerId)],
);

/**
 * مرفقات المصروفات (صورة الإيصال أو ملف PDF). تُحفظ في القاعدة نفسها لتعمل بلا خدمة تخزين إضافية؛
 * الصور تُصغَّر في المتصفح قبل الرفع. مرفق بلا مصروف = رُفع ولم يُحفظ المصروف بعد.
 */
export const attachments = pgTable(
  "attachments",
  {
    id: id(),
    expenseId: uuid().references(() => expenses.id, { onDelete: "cascade" }),
    fileName: text().notNull().default(""),
    mimeType: text().notNull(),
    size: integer().notNull(),
    data: bytea().notNull(),
    createdBy: uuid().references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("attachments_expense_idx").on(t.expenseId)],
);

export type Contribution = typeof contributions.$inferSelect;
export type ExpenseCategory = typeof expenseCategories.$inferSelect;
export type OperatingCost = typeof operatingCosts.$inferSelect;
export type Expense = typeof expenses.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type Transfer = typeof transfers.$inferSelect;
