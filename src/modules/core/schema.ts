import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, hours, id, money, pct } from "../../db/columns";

/** الشركاء: أصحاب الطاقة التشغيلية وحصص الأرباح. */
export const partners = pgTable("partners", {
  id: id(),
  name: text().notNull(),
  title: text().notNull().default(""),
  weeklyHours: hours().notNull().default(15),
  /** السعر الحقيقي لساعة الشريك (تكلفة الفرصة)، لا سعر البيع. */
  hourlyCost: money().notNull().default(100),
  /** حصته من أرباح المشاريع المشتركة. */
  profitSharePct: pct().notNull().default(50),
  active: boolean().notNull().default(true),
  sort: integer().notNull().default(0),
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: id(),
  name: text().notNull(),
  email: text().notNull().unique(),
  passwordHash: text().notNull(),
  role: text().$type<"admin" | "member">().notNull().default("member"),
  partnerId: uuid().references(() => partners.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/** صف واحد (id = 1) يحمل قواعد الشركة المالية والتسعيرية. */
export const settings = pgTable("settings", {
  id: integer().primaryKey().default(1),
  companyName: text().notNull().default("مطياف"),
  currency: text().notNull().default("ر.س"),

  // بيانات الفوترة: تظهر في الفواتير وسندات القبض.
  /** الرقم الضريبي (15 رقماً يبدأ وينتهي بـ 3). فارغ = غير مسجّل في ضريبة القيمة المضافة. */
  vatNumber: text().notNull().default(""),
  /** رقم السجل التجاري أو وثيقة العمل الحر. */
  crNumber: text().notNull().default(""),
  companyAddress: text().notNull().default(""),

  monthlyRevenueTarget: money().notNull().default(5000),
  monthlyExpenseCap: money().notNull().default(1000),

  // توزيع العوائد
  treasuryPct: pct().notNull().default(20),
  finderPct: pct().notNull().default(20),
  executorPct: pct().notNull().default(60),

  // التسعير
  targetMarginPct: pct().notNull().default(30),
  minMarginPct: pct().notNull().default(30),
  defaultRiskPct: pct().notNull().default(15),
  downPaymentPct: pct().notNull().default(50),
  meterOpeningFee: money().notNull().default(100),
  meterHourlyRate: money().notNull().default(150),
  vatEnabled: boolean().notNull().default(false),
  vatPct: pct().notNull().default(15),
  quoteValidityDays: integer().notNull().default(14),
  quoteTerms: text()
    .notNull()
    .default("دفعة مقدمة عند التعاقد والباقي عند التسليم. أي طلب خارج النطاق المذكور يُسعَّر بشكل مستقل."),

  // السعة التشغيلية
  workingWeeks: integer().notNull().default(48),
  utilizationPct: pct().notNull().default(60),

  // حدود التنبيه
  hoursOverrunAlertPct: pct().notNull().default(20),
  clientConcentrationAlertPct: pct().notNull().default(50),
  /** مصروف بهذا المبلغ أو أكثر يحتاج موافقة الشريك الآخر. صفر = بلا موافقات. */
  expenseApprovalThreshold: money().notNull().default(500),

  /** أسعار الصرف الافتراضية لتسجيل المصروفات بعملات أخرى (ريالات لكل وحدة). */
  fxRates: jsonb().$type<Record<string, number>>().notNull().default({ USD: 3.75, EUR: 4.05, GBP: 4.75, AED: 1.02 }),
  /** مهلة حل طلبات الدعم بالساعات لكل أولوية (اتفاقية مستوى الخدمة). */
  slaHours: jsonb().$type<Record<string, number>>().notNull().default({ urgent: 4, high: 24, normal: 72, low: 168 }),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/**
 * سجل النشاط: من فعل ماذا ومتى. يحمي الثقة بين الشريكين، ويحفظ نسخة من السجل المحذوف
 * (snapshot) لما يمكن التراجع عن حذفه.
 */
export const activityLog = pgTable(
  "activity_log",
  {
    id: id(),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** اسم الفاعل وقت الحدث: يبقى حتى لو حُذف المستخدم، و«العميل» لما يحدث من رابط العرض. */
    actorName: text().notNull(),
    action: text().notNull(),
    entity: text().notNull(),
    entityId: text(),
    summary: text().notNull(),
    amount: money(),
    snapshot: jsonb(),
    restoredAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("activity_log_created_idx").on(t.createdAt), index("activity_log_entity_idx").on(t.entity)],
);

export type Partner = typeof partners.$inferSelect;
export type User = typeof users.$inferSelect;
export type Settings = typeof settings.$inferSelect;
