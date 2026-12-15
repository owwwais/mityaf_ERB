"use client";

import { useEffect } from "react";
import { ActionForm, CheckboxField, TextAreaField, TextField } from "@/components/form";
import { acceptQuoteByToken, markQuoteViewed } from "../public-actions";

/** يسجّل فتح العميل للعرض. يعمل في المتصفح فقط، فلا تحتسب معاينات الروابط الآلية. */
export function ViewBeacon({ token }: { token: string }) {
  useEffect(() => {
    void markQuoteViewed(token);
  }, [token]);
  return null;
}

export function AcceptPanel({ token, companyName }: { token: string; companyName: string }) {
  return (
    <section className="no-print mt-10 rounded-md border border-line-strong bg-tile p-5 sm:p-6">
      <h2 className="text-base font-bold">الموافقة على العرض</h2>
      <p className="mt-1 mb-4 text-sm leading-relaxed text-ink-2">
        بموافقتك يبدأ {companyName} التجهيز للمشروع، ونتواصل معك لترتيب الدفعة المقدمة وموعد البدء.
      </p>
      <ActionForm action={acceptQuoteByToken.bind(null, token)} submitLabel="أوافق على العرض" className="grid gap-4 sm:grid-cols-2">
        <TextField label="اسمك الكامل" name="name" autoComplete="name" required />
        <TextAreaField label="ملاحظة (اختياري)" name="note" rows={1} className="sm:row-span-2" />
        <div className="self-end">
          <CheckboxField label="اطلعت على النطاق والسعر والشروط أعلاه وأوافق عليها" name="agree" />
        </div>
      </ActionForm>
    </section>
  );
}
