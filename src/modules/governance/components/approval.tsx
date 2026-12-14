"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Check, Clock3, LoaderCircle, ShieldCheck, X } from "lucide-react";
import { useToast } from "@/components/feedback";
import { Badge, cx } from "@/components/ui";
import { money } from "@/lib/format";
import { decideApproval, requestQuoteApproval } from "../actions";
import type { InboxItem, QuoteApprovalView } from "../queries";

/** قرار الشريك: موافقة (الملاحظة اختيارية) أو اعتراض (بسبب). */
export function DecisionForm({ approvalId, self = false, compact = false }: { approvalId: string; self?: boolean; compact?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const noteId = useId();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const decide = (decision: "approved" | "rejected") =>
    startTransition(async () => {
      setError(null);
      const fd = new FormData();
      fd.set("note", note);
      const res = await decideApproval(approvalId, decision, fd).catch(() => ({ ok: false as const, message: "تعذّر الحفظ. تحقق من الاتصال." }));
      if (!res.ok) return setError(res.message);
      toast(res.message ?? "حُفظ القرار.", { tone: decision === "approved" ? "success" : undefined });
      router.refresh();
    });

  return (
    <div className="space-y-2">
      <label htmlFor={noteId} className="sr-only">
        ملاحظة على القرار
      </label>
      <textarea
        id={noteId}
        className={cx("input min-h-0 py-2 text-[13px]", compact ? "h-9" : "h-16")}
        rows={compact ? 1 : 2}
        placeholder="ملاحظة (مطلوبة عند الاعتراض)"
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
      />
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary btn-sm flex-1" disabled={pending} onClick={() => decide("approved")}>
          {pending ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />}
          {self ? "اعتماد ذاتي" : "موافقة"}
        </button>
        <button type="button" className="btn btn-secondary btn-sm flex-1" disabled={pending} onClick={() => decide("rejected")}>
          <X size={15} /> اعتراض
        </button>
      </div>
    </div>
  );
}

/** لوحة الموافقة في صفحة العرض: لماذا يحتاجها، وأين وصل الطلب، وما يستطيع المستخدم فعله. */
export function QuoteApprovalPanel({ quoteId, view }: { quoteId: string; view: QuoteApprovalView }) {
  const router = useRouter();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const a = view.approval;

  const request = () =>
    startTransition(async () => {
      setError(null);
      const fd = new FormData();
      fd.set("note", note);
      const res = await requestQuoteApproval(quoteId, fd).catch(() => ({ ok: false as const, message: "تعذّر الإرسال. تحقق من الاتصال." }));
      if (!res.ok) return setError(res.message);
      toast(res.message ?? "أُرسل الطلب.");
      router.refresh();
    });

  const tone = view.state === "approved" ? "border-success/30 bg-success-soft" : view.state === "rejected" ? "border-danger/30 bg-danger-soft" : "border-warning/30 bg-warning-soft";

  return (
    <section aria-label="موافقة الشريك" className={cx("space-y-2.5 rounded-sm border px-3 py-3 text-[13px] leading-relaxed", tone)}>
      <p className="flex items-center gap-1.5 font-semibold text-ink-strong">
        <ShieldCheck size={15} aria-hidden />
        {view.state === "approved" ? "وافق شريكك على هذا السعر" : view.state === "rejected" ? "اعترض شريكك على هذا السعر" : view.state === "pending" ? "بانتظار موافقة شريكك" : "يحتاج موافقة شريكك"}
      </p>
      <p className="text-ink-2">{view.reasons.join("، ")}.</p>

      {a?.requestNote && (
        <p className="text-ink-2">
          <span className="text-ink-3">{a.requesterName ?? "الطلب"}: </span>
          {a.requestNote}
        </p>
      )}
      {a && a.status !== "pending" && (
        <p className="text-ink-2">
          <span className="text-ink-3">{a.deciderName ?? "الشريك"}: </span>
          {a.decisionNote || (a.status === "approved" ? "موافق." : "")}
        </p>
      )}

      {(view.state === "required" || view.state === "rejected") && (
        <div className="space-y-2">
          {view.stale && <p className="text-ink-3">وافق شريكك على سعر سابق، ثم تغيّر العرض.</p>}
          <label className="sr-only" htmlFor="approval-note">
            لماذا هذا السعر؟
          </label>
          <textarea
            id="approval-note"
            className="input h-16 min-h-0 py-2 text-[13px]"
            placeholder="لماذا هذا السعر؟ مثال: عميل استراتيجي يفتح قطاعاً جديداً."
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}
          <button type="button" className="btn btn-secondary btn-sm w-full" disabled={pending} onClick={request}>
            {pending ? <LoaderCircle size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
            {view.state === "rejected" ? "اطلب الموافقة من جديد" : "اطلب موافقة شريكك"}
          </button>
        </div>
      )}

      {view.state === "pending" && a && view.canDecide && <DecisionForm approvalId={a.id} self={view.self} compact />}
      {view.state === "pending" && view.isRequester && !view.canDecide && (
        <p className="flex items-center gap-1.5 text-ink-3">
          <Clock3 size={14} aria-hidden /> يظهر الطلب لشريكك في لوحة القيادة.
        </p>
      )}
    </section>
  );
}

/** صف في صندوق الموافقات. */
export function InboxRow({ item, decide }: { item: InboxItem; decide: boolean }) {
  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={item.href} className="font-medium text-ink-strong hover:underline">
            {item.summary}
          </Link>
          <p className="text-xs text-ink-3">
            {item.requesterName ?? "—"} · {item.reasonLabels.join("، ")}
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-2">
          <span className="text-sm font-semibold">{money(item.amount, { digits: 0 })}</span>
          {!decide && <Badge tone="warning">بانتظار شريكك</Badge>}
        </span>
      </div>
      {item.requestNote && <p className="rounded-sm bg-surface-2 px-2.5 py-1.5 text-[13px] text-ink-2">{item.requestNote}</p>}
      {decide && <DecisionForm approvalId={item.id} self={item.self} compact />}
    </li>
  );
}
