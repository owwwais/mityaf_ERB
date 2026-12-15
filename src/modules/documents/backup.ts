// النسخة الاحتياطية: كل جداول قاعدة البيانات في ملف Excel، ورقة لكل جدول. وحدة خادم عادية يستدعيها مسار التنزيل.
// لا تحمل كلمات المرور ولا روابط المشاركة ولا الملفات الثنائية: من يفتح الملف لا يدخل به النظام.

import { getTableColumns, is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import { getDb, schema } from "@/db";
import { buildXlsx, type Cell, type Sheet } from "@/lib/xlsx";

/** أسماء الأوراق بالترتيب الذي يقرؤه الشريك: المال أولاً ثم العمل ثم الإعدادات. */
const SHEETS: Record<string, string> = {
  payments: "الدفعات",
  expenses: "المصروفات",
  invoices: "الفواتير",
  transfers: "التحويلات",
  contributions: "المساهمات",
  operating_costs: "التكاليف المتكررة",
  subscriptions: "الاشتراكات",
  projects: "المشاريع",
  installments: "الأقساط",
  time_logs: "الساعات",
  quotes: "عروض الأسعار",
  clients: "العملاء",
  client_activities: "تواصل العملاء",
  tickets: "طلبات الدعم",
  approvals: "الموافقات",
  weekly_reviews: "المحاضر الأسبوعية",
  goals: "الأهداف",
  hypothesis_notes: "قرارات الفرضيات",
  services: "الخدمات",
  expense_categories: "فئات المصروفات",
  partners: "الشركاء",
  users: "المستخدمون",
  settings: "الإعدادات",
  attachments: "المرفقات",
  activity_log: "سجل النشاط",
};

/** أعمدة لا تخرج من النظام: أسرار الدخول وروابط المشاركة. */
const SECRET = /password|hash|token|secret/i;

function cell(value: unknown): Cell {
  if (value == null) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Uint8Array) return null;
  return JSON.stringify(value);
}

export type Backup = { bytes: Uint8Array; tables: number; rows: number };

export async function buildBackup(meta: { companyName: string; by: string; at: Date }): Promise<Backup> {
  const db = await getDb();
  const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTable));
  const order = Object.keys(SHEETS);
  const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length);
  tables.sort((a, b) => rank(getTableConfig(a).name) - rank(getTableConfig(b).name));

  const sheets: Sheet[] = [];
  const counts: [string, number][] = [];
  let total = 0;
  for (const table of tables) {
    const name = getTableConfig(table).name;
    const columns = Object.entries(getTableColumns(table)).filter(([key, col]) => !SECRET.test(key) && col.getSQLType() !== "bytea");
    const rows = (await db.select().from(table)) as Record<string, unknown>[];
    sheets.push({ name: SHEETS[name] ?? name, rows: [columns.map(([key]) => key), ...rows.map((r) => columns.map(([key]) => cell(r[key])))] });
    counts.push([SHEETS[name] ?? name, rows.length]);
    total += rows.length;
  }

  const about: Sheet = {
    name: "عن النسخة",
    rows: [
      ["البند", "القيمة"],
      ["الشركة", meta.companyName],
      ["وقت النسخة (UTC)", meta.at.toISOString()],
      ["أنشأها", meta.by],
      ["ما لا تحويه", "كلمات المرور وروابط مشاركة العروض وصور الإيصالات (أسماؤها فقط في ورقة المرفقات)."],
      ["المبالغ", "بالريال السعودي، والتواريخ بصيغة YYYY-MM-DD، والأوقات بتوقيت UTC."],
      [],
      ["الورقة", "عدد السجلات"],
      ...counts,
    ],
  };
  return { bytes: buildXlsx([about, ...sheets]), tables: sheets.length, rows: total };
}
