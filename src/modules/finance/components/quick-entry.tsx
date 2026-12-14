"use client";

import { useRef, useState } from "react";
import { Wand2 } from "lucide-react";
import { fillForm } from "@/components/fill-form";
import { dayLabel } from "@/lib/format";
import { CURRENCIES, METHODS, TREASURY_LABEL } from "../constants";
import { parseQuickExpense, type QuickContext } from "../quick-parse";

/** سطر واحد يملأ نموذج المصروف: «120 دولار فيقما أمس». المستخدم يراجع الحقول ثم يحفظ. */
export function QuickEntry({ context }: { context: QuickContext }) {
  const input = useRef<HTMLInputElement>(null);
  const [summary, setSummary] = useState<string[] | null>(null);

  async function apply() {
    const text = input.current?.value.trim();
    const form = input.current?.form;
    if (!text || !form) return;
    const r = parseQuickExpense(text, context);
    const foreign = r.currency !== "SAR";
    await fillForm(form, {
      currency: r.currency,
      amount: r.amount != null && !foreign ? String(r.amount) : null,
      originalAmount: r.amount != null && foreign ? String(r.amount) : null,
      date: r.date,
      description: r.description || null,
      categoryId: r.categoryId,
      projectId: r.projectId,
      paidBy: r.paidBy === undefined ? null : (r.paidBy ?? ""),
      method: r.method,
    });
    const label = (list: { value: string; label: string }[], v: string | null) => list.find((o) => o.value === v)?.label;
    setSummary(
      [
        r.amount != null ? `${r.amount} ${foreign ? r.currency : CURRENCIES.SAR.short}` : "المبلغ: اكتبه",
        r.date ? dayLabel(r.date) : null,
        label(context.categories, r.categoryId),
        label(context.projects, r.projectId),
        r.paidBy === undefined ? null : r.paidBy === null ? TREASURY_LABEL : label(context.partners, r.paidBy),
        r.method ? METHODS[r.method] : null,
      ].filter((x): x is string => !!x),
    );
  }

  return (
    <div className="rounded-sm border border-line bg-surface-2/60 p-3">
      <label htmlFor="quick-entry" className="label flex items-center gap-1.5">
        <Wand2 size={14} className="text-accent" aria-hidden />
        اكتبه بجملة
      </label>
      <div className="flex gap-1.5">
        <input
          ref={input}
          id="quick-entry"
          type="text"
          className="input min-w-0 flex-1"
          placeholder="مثال: 120 دولار فيقما أمس من الخزينة"
          autoComplete="off"
          enterKeyHint="done"
          data-autofocus
          onKeyDown={(e) => {
            // Enter هنا يملأ الحقول ولا يرسل النموذج.
            if (e.key === "Enter") {
              e.preventDefault();
              apply();
            }
          }}
        />
        <button type="button" className="btn btn-secondary shrink-0" onClick={apply}>
          املأ
        </button>
      </div>
      {summary && (
        <p className="mt-2 text-xs leading-relaxed text-ink-3" role="status">
          فهمت: {summary.join(" · ")}. راجع الحقول ثم احفظ.
        </p>
      )}
    </div>
  );
}
