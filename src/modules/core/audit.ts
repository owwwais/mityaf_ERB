// سجل النشاط. وحدة خادم عادية: تُستدعى من الإجراءات بعد نجاحها، ولا تُفشل الإجراء أبداً.

import { getDb } from "@/db";
import { activityLog } from "@/db/schema";

export const AUDIT_ACTIONS = {
  create: "أضاف",
  update: "عدّل",
  delete: "حذف",
  restore: "استعاد",
  status: "غيّر الحالة",
  login: "دخل",
  settings: "غيّر الإعدادات",
  export: "صدّر",
} as const;
export type AuditAction = keyof typeof AUDIT_ACTIONS;

export const AUDIT_ENTITIES = {
  expense: "مصروف",
  operating_cost: "تكلفة متكررة",
  payment: "دفعة",
  transfer: "تحويل",
  contribution: "مساهمة",
  client: "عميل",
  project: "مشروع",
  time_log: "ساعات",
  installment: "قسط",
  quote: "عرض سعر",
  subscription: "اشتراك",
  review: "محضر أسبوعي",
  settings: "إعدادات",
  partner: "شريك",
  user: "مستخدم",
  category: "فئة",
  service: "خدمة",
  ticket: "طلب دعم",
  approval: "موافقة",
  activity: "نشاط عميل",
  goal: "هدف",
  hypothesis: "فرضية",
  invoice: "فاتورة",
  backup: "نسخة احتياطية",
  system: "النظام",
} as const;
export type AuditEntity = keyof typeof AUDIT_ENTITIES;

/** نافذة التراجع عن الحذف: بعدها يبقى الحدث في السجل للاطلاع فقط. */
export const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000;
/** الأنواع التي يحفظ حذفها نسخة قابلة للاستعادة. */
export const RESTORABLE_ENTITIES: AuditEntity[] = ["expense", "payment", "transfer", "time_log"];

export type AuditActor = { id: string | null; name: string };

export type AuditEntry = {
  action: AuditAction;
  entity: AuditEntity;
  entityId?: string | null;
  /** جملة عربية قصيرة تصف ما حدث، مثل: سجّل مصروف «استضافة» */
  summary: string;
  amount?: number | null;
  /** نسخة السجل المحذوف، لإمكان التراجع. */
  snapshot?: unknown;
};

/** يسجّل الحدث ويعيد رقمه. أي خطأ هنا يُكتب في السجلات ولا يوقف الإجراء الأصلي. */
export async function audit(actor: AuditActor, entry: AuditEntry): Promise<string | null> {
  try {
    const db = await getDb();
    const [row] = await db
      .insert(activityLog)
      .values({
        userId: actor.id,
        actorName: actor.name,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        summary: entry.summary,
        amount: entry.amount ?? null,
        snapshot: entry.snapshot === undefined ? null : JSON.parse(JSON.stringify(entry.snapshot)),
      })
      .returning({ id: activityLog.id });
    return row.id;
  } catch (error) {
    console.error("[audit] failed to record activity", error);
    return null;
  }
}

export const actorOf = (user: { id: string; name: string }): AuditActor => ({
  id: user.id,
  name: user.name,
});

/** مبلغ للجملة الوصفية: 1,250 ر.س */
export const sar = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ر.س`;
