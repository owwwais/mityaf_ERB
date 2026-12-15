"use client";

import { useState, useTransition } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { Modal, useCloseModal } from "@/components/modal";
import { Alert, Badge } from "@/components/ui";
import type { ScopeAnalysis } from "../../ai/scope";
import { analyzeScopeAction } from "../actions";

const CLARITY = { clear: { label: "نطاق واضح", risk: 10 }, medium: { label: "نطاق متوسط الوضوح", risk: 20 }, vague: { label: "نطاق غامض", risk: 35 } } as const;

function Panel({ serviceId, onApply }: { serviceId: string | null; onApply: (a: ScopeAnalysis) => void }) {
  const close = useCloseModal();
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState<ScopeAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      setError(null);
      const res = await analyzeScopeAction(notes, serviceId);
      if (res.ok) setResult(res.analysis);
      else setError(res.message);
    });

  if (result) {
    const hours = result.items.reduce((s, i) => s + i.hours, 0);
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={result.clarity === "clear" ? "success" : result.clarity === "medium" ? "warning" : "danger"}>{CLARITY[result.clarity].label}</Badge>
          <span className="text-sm text-ink-2">
            {result.items.length} بنود · نحو {Math.round(hours)} ساعة قبل هامش المخاطرة
          </span>
        </div>
        {result.problem && <p className="text-sm leading-relaxed"><strong>المشكلة كما أكدها العميل:</strong> {result.problem}</p>}
        <ol className="divide-y divide-line rounded-sm border border-line text-sm">
          {result.items.map((item, i) => (
            <li key={i} className="flex gap-3 px-3 py-2">
              <span className="w-12 shrink-0 font-semibold text-ink-3">{item.hours} س</span>
              <span>
                {item.title}
                <span className="block text-xs text-ink-3">معيار القبول: {item.acceptance}</span>
              </span>
            </li>
          ))}
        </ol>
        {result.questions.length > 0 && (
          <Alert level="warning" title="أسئلة قبل اعتماد السعر">
            <ul className="list-disc ps-5">
              {result.questions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
          </Alert>
        )}
        <p className="text-xs leading-relaxed text-ink-3">
          الساعات تقدير أولي يراجعه الشريكان. عند التطبيق: تُضاف البنود، ويُضبط هامش المخاطرة على {CLARITY[result.clarity].risk}٪، ويُكمَّل النطاق، وتنتقل الأسئلة
          والافتراضات إلى الملاحظات الداخلية.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              onApply(result);
              close?.();
            }}
          >
            تطبيق على العرض
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setResult(null)}>
            تعديل الملاحظات
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <label className="label" htmlFor="scope-notes">
        ملاحظات جلسة التشخيص أو تفريغها
      </label>
      <textarea
        id="scope-notes"
        className="input"
        rows={9}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="مثال: العميل عنده 3 فروع، يسجل الطلبات في الواتساب ويضيع بعضها. يريد نظاماً يستقبل الطلبات… يستخدمه الكاشير والمدير…"
      />
      {error && (
        <p role="alert" className="rounded-sm border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" disabled={pending || notes.trim().length < 40} onClick={run}>
          {pending ? <LoaderCircle size={16} className="animate-spin" /> : <Sparkles size={16} />}
          {pending ? "يحلّل… (قد يستغرق دقيقة)" : "حوّلها إلى نطاق"}
        </button>
        <span className="text-xs text-ink-3">تُرسل الملاحظات إلى Claude لتحليلها، ولا يُحفظ شيء قبل التطبيق.</span>
      </div>
    </div>
  );
}

/** زر «من ملاحظات الجلسة» في حاسبة التسعير: وكيل «محلل احتياجات العميل ونطاق العمل». */
export function ScopeAssistant({ aiEnabled, serviceId, onApply }: { aiEnabled: boolean; serviceId: string | null; onApply: (a: ScopeAnalysis) => void }) {
  return (
    <Modal
      trigger={<><Sparkles size={15} /> من ملاحظات الجلسة</>}
      triggerClassName="btn btn-secondary btn-sm"
      title="من ملاحظات الجلسة إلى نطاق قابل للتسعير"
      description="يفصل ما أكده العميل عن افتراضاتنا، ويقترح البنود وساعاتها ومعايير القبول وما يجب سؤاله قبل التسعير."
      wide
    >
      {aiEnabled ? (
        <Panel serviceId={serviceId} onApply={onApply} />
      ) : (
        <Alert level="info" title="الميزة غير مفعّلة بعد">
          تحتاج مفتاح Claude API: أضيفوا المتغير ANTHROPIC_API_KEY في إعدادات الخادم (Vercel ← Settings ← Environment Variables) ثم أعيدوا النشر.
        </Alert>
      )}
    </Modal>
  );
}
