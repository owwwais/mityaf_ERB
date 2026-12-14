"use client";

import { useReducer } from "react";
import { useFieldError } from "@/components/form";
import { cx } from "@/components/ui";
import { parseNumber } from "@/lib/validation";
import { CURRENCIES, CURRENCY_KEYS, type Currency } from "../constants";

type State = { currency: Currency; original: string; rate: string; sar: string };
type Action = { type: "currency"; value: string } | { type: "original" | "rate" | "sar"; value: string };

const num = (s: string) => {
  const n = parseNumber(s);
  return Number.isFinite(n) ? n : NaN;
};
const fmt = (n: number, digits: number) => (Number.isFinite(n) ? String(Math.round(n * 10 ** digits) / 10 ** digits) : "");

function reducer(rates: Record<string, number>) {
  return (state: State, action: Action): State => {
    switch (action.type) {
      case "currency": {
        const next = (CURRENCY_KEYS as readonly string[]).includes(action.value) ? (action.value as Currency) : "SAR";
        if (next === state.currency) return state;
        // الرقم المكتوب قبل اختيار العملة يُفهم بالعملة المختارة.
        const typed = state.currency === "SAR" ? state.sar : state.original;
        if (next === "SAR") return { currency: "SAR", original: "", rate: "", sar: typed };
        const rate = rates[next] ? String(rates[next]) : "";
        return { currency: next, original: typed, rate, sar: typed ? fmt(num(typed) * num(rate), 2) : "" };
      }
      case "original":
        return { ...state, original: action.value, sar: action.value ? fmt(num(action.value) * num(state.rate), 2) : "" };
      case "rate":
        return { ...state, rate: action.value, sar: state.original ? fmt(num(state.original) * num(action.value), 2) : state.sar };
      case "sar": {
        // من يعرف ما خُصم فعلاً بالريال يكتبه، فيُستنتج سعر الصرف الفعلي (شاملاً رسوم البطاقة).
        const original = num(state.original);
        const rate = state.currency !== "SAR" && original > 0 && action.value ? fmt(num(action.value) / original, 6) : state.rate;
        return { ...state, sar: action.value, rate };
      }
    }
  };
}

export type CurrencyDefaults = { amount?: number; currency?: string; originalAmount?: number | null; fxRate?: number | null };

/** حقل المبلغ مع العملة. بالريال: حقل واحد. بعملة أخرى: المبلغ الأصلي وسعر الصرف والناتج بالريال، مترابطة. */
export function CurrencyAmount({ rates, defaults, autoFocus }: { rates: Record<string, number>; defaults?: CurrencyDefaults; autoFocus?: boolean }) {
  const amountError = useFieldError("amount");
  const originalError = useFieldError("originalAmount");
  const error = amountError ?? originalError;
  const initialCurrency = (CURRENCY_KEYS as readonly string[]).includes(defaults?.currency ?? "") ? (defaults!.currency as Currency) : "SAR";
  const [state, dispatch] = useReducer(reducer(rates), {
    currency: initialCurrency,
    original: initialCurrency !== "SAR" && defaults?.originalAmount != null ? String(defaults.originalAmount) : "",
    rate: initialCurrency !== "SAR" ? String(defaults?.fxRate ?? rates[initialCurrency] ?? "") : "",
    sar: defaults?.amount != null ? String(defaults.amount) : "",
  });
  const foreign = state.currency !== "SAR";
  const on = (type: "original" | "rate" | "sar") => (e: React.ChangeEvent<HTMLInputElement>) => dispatch({ type, value: e.target.value });

  return (
    <>
      <div>
        <label className="label" htmlFor={foreign ? "f-originalAmount" : "f-amount"}>
          {foreign ? `المبلغ بال${CURRENCIES[state.currency].label.split(" ")[0]}` : "المبلغ"}
        </label>
        <div className="flex gap-1.5">
          <input
            id={foreign ? "f-originalAmount" : "f-amount"}
            name={foreign ? "originalAmount" : "amount"}
            type="text"
            inputMode="decimal"
            dir="ltr"
            className="input min-w-0 flex-1 text-right"
            autoComplete="off"
            autoFocus={autoFocus}
            required
            aria-invalid={error ? true : undefined}
            value={foreign ? state.original : state.sar}
            onChange={on(foreign ? "original" : "sar")}
          />
          <select name="currency" aria-label="العملة" className="input w-[6.5rem] shrink-0" value={state.currency} onChange={(e) => dispatch({ type: "currency", value: e.target.value })}>
            {CURRENCY_KEYS.map((c) => (
              <option key={c} value={c}>
                {c === "SAR" ? "ر.س" : c}
              </option>
            ))}
          </select>
        </div>
        {error && <p className="mt-1 text-xs font-medium text-danger">{error}</p>}
      </div>
      {foreign && (
        <div className={cx("grid grid-cols-2 gap-3 rounded-sm border border-line bg-tile/60 p-3 sm:order-last sm:col-span-2")}>
          <div>
            <label className="label" htmlFor="f-fxRate">
              سعر الصرف
            </label>
            <input id="f-fxRate" name="fxRate" type="text" inputMode="decimal" dir="ltr" className="input text-right" autoComplete="off" value={state.rate} onChange={on("rate")} />
          </div>
          <div>
            <label className="label" htmlFor="f-amount">
              بالريال
            </label>
            <div className="relative">
              <input id="f-amount" name="amount" type="text" inputMode="decimal" dir="ltr" className="input pl-12 text-right" autoComplete="off" required value={state.sar} onChange={on("sar")} />
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[13px] text-ink-3">ر.س</span>
            </div>
          </div>
          <p className="col-span-2 text-xs leading-relaxed text-ink-3">
            {state.currency === "USD" ? "الدولار مربوط عند 3.75. " : ""}دفعت بالبطاقة؟ اكتب ما خُصم فعلاً بالريال من كشف الحساب، فيُحسب سعر الصرف الفعلي شاملاً الرسوم.
          </p>
        </div>
      )}
    </>
  );
}
