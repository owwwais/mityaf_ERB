// بوابة الموافقات على الخادم. وحدة عادية (لا "use server"): تُستدعى من إجراءات التسعير والمصروفات
// بعد requireUser، ولا تُستدعى من المتصفح مباشرة.

import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB, Tx } from "@/db";
import { approvals } from "@/db/schema";
import { sar } from "../core/audit";
import {
  expenseFingerprint,
  expenseNeedsApproval,
  gateState,
  quoteApprovalReasons,
  quoteFingerprint,
  type ApprovalKind,
  type ApprovalReason,
  type GateState,
} from "./rules";
import type { Approval } from "./schema";

type Db = DB | Tx;

export async function latestApproval(db: Db, kind: ApprovalKind, entityId: string): Promise<Approval | null> {
  const [row] = await db
    .select()
    .from(approvals)
    .where(and(eq(approvals.kind, kind), eq(approvals.entityId, entityId)))
    .orderBy(desc(approvals.createdAt))
    .limit(1);
  return row ?? null;
}

/** أحدث طلب لكل سجل من مجموعة سجلات، لعرض شاراتها في القوائم. */
export async function latestApprovals(db: Db, kind: ApprovalKind, ids: string[]): Promise<Map<string, Approval>> {
  const map = new Map<string, Approval>();
  if (ids.length === 0) return map;
  const rows = await db
    .select()
    .from(approvals)
    .where(and(eq(approvals.kind, kind), inArray(approvals.entityId, ids)))
    .orderBy(desc(approvals.createdAt));
  for (const r of rows) if (!map.has(r.entityId)) map.set(r.entityId, r);
  return map;
}

export type QuoteGate = { state: GateState; reasons: ApprovalReason[]; fingerprint: string; approval: Approval | null };

export async function quoteGate(db: Db, quote: { id: string; price: number; marginPct: number }, ctx: { minMarginPct: number; workloadLevel: string }): Promise<QuoteGate> {
  const reasons = quoteApprovalReasons(quote, ctx.minMarginPct, ctx.workloadLevel);
  const fingerprint = quoteFingerprint(quote);
  const approval = reasons.length ? await latestApproval(db, "quote", quote.id) : null;
  return { state: gateState(reasons, approval, fingerprint), reasons, fingerprint, approval };
}

/**
 * يُبقي طلب موافقة المصروف متسقاً مع مبلغه بعد كل حفظ:
 * تحت الحد ← يُلغى الطلب المعلّق. مبلغ وافق عليه الشريك أو أقل منه ← تبقى الموافقة.
 * مبلغ جديد فوق الحد ← طلب معلّق (يُحدَّث القائم بدل تكراره).
 */
export async function syncExpenseApproval(
  db: Db,
  expense: { id: string; amount: number; description: string },
  threshold: number,
  userId: string,
): Promise<"pending" | "approved" | "rejected" | null> {
  const latest = await latestApproval(db, "expense", expense.id);
  if (!expenseNeedsApproval(expense.amount, threshold)) {
    if (latest?.status === "pending") await db.delete(approvals).where(eq(approvals.id, latest.id));
    return null;
  }
  const fingerprint = expenseFingerprint(expense.amount);
  if (latest && latest.fingerprint === fingerprint) return latest.status;
  if (latest?.status === "approved" && expense.amount <= latest.amount) return "approved";
  const summary = `مصروف «${expense.description}» بمبلغ ${sar(expense.amount)}`;
  if (latest?.status === "pending") {
    await db.update(approvals).set({ fingerprint, amount: expense.amount, summary, requestedBy: userId }).where(eq(approvals.id, latest.id));
  } else {
    await db.insert(approvals).values({ kind: "expense", entityId: expense.id, reasons: ["large_expense"], summary, amount: expense.amount, fingerprint, requestedBy: userId });
  }
  return "pending";
}
