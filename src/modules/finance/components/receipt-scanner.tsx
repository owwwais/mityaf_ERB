"use client";

import { useRef, useState } from "react";
import { Camera, LoaderCircle, Paperclip, Sparkles, X } from "lucide-react";
import { fillForm } from "@/components/fill-form";
import { uploadReceipt } from "../actions";
import { CURRENCY_KEYS } from "../constants";

/** يصغّر الصورة في المتصفح قبل الرفع: أسرع على الجوال وأخف على القاعدة. */
async function shrink(file: File): Promise<File> {
  if (file.type === "application/pdf") return file;
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("encode");
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}

type Field = "amount" | "originalAmount" | "currency" | "date" | "vendor" | "description" | "categoryId";

/**
 * زر «صورة الإيصال» داخل نموذج المصروف: يرفع الصورة، ويملأ حقول النموذج نفسه بما قرأه الذكاء الاصطناعي.
 * في مصروف قائم لا يغيّر إلا الحقول الفارغة.
 */
export function ReceiptScanner({ aiEnabled, editing, existingId }: { aiEnabled: boolean; editing: boolean; existingId?: string | null }) {
  const hidden = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [attachmentId, setAttachmentId] = useState("");

  async function fill(values: Partial<Record<Field, string | null>>) {
    const form = hidden.current?.form;
    if (form) await fillForm(form, values, { onlyEmpty: editing });
  }

  async function onPick(file: File | undefined) {
    if (!file) return;
    setState("busy");
    setMessage(aiEnabled ? "يرفع الإيصال ويقرؤه…" : "يرفع الإيصال…");
    try {
      const ready = await shrink(file);
      setPreview(ready.type.startsWith("image/") ? URL.createObjectURL(ready) : null);
      const body = new FormData();
      body.set("file", ready);
      const res = await uploadReceipt(body);
      if (!res.ok) {
        setState("error");
        setMessage(res.message);
        return;
      }
      setAttachmentId(res.attachmentId);
      const x = res.extracted;
      if (x) {
        const currency = x.currency?.toUpperCase() ?? "SAR";
        const known = (CURRENCY_KEYS as readonly string[]).includes(currency);
        const foreign = currency !== "SAR";
        const amount = x.amount == null ? null : String(x.amount);
        await fill({
          // العملة أولاً، فيظهر حقل المبلغ الأصلي ويُحسب الريال بسعر الصرف من الإعدادات.
          currency: known ? currency : null,
          amount: foreign ? null : amount,
          originalAmount: foreign && known ? amount : null,
          date: x.date,
          vendor: x.vendor,
          description: x.description,
          categoryId: x.categoryId,
        });
        setState("done");
        setMessage(
          [
            "قُرئ الإيصال وعُبّئت الحقول. راجعها قبل الحفظ.",
            foreign && x.amount != null
              ? known
                ? `الفاتورة بعملة ${currency}: راجع سعر الصرف، أو اكتب ما خُصم فعلاً بالريال.`
                : `المبلغ ${x.amount} ${currency}: حوّله إلى الريال وأدخله يدوياً.`
              : null,
            x.note,
          ]
            .filter(Boolean)
            .join(" "),
        );
      } else {
        setState("done");
        setMessage(res.aiMessage ?? "أُرفق الإيصال بالمصروف.");
      }
    } catch {
      setState("error");
      setMessage("تعذّر قراءة الصورة. التقطها بصيغة JPG أو PNG وحاول مجدداً.");
    } finally {
      if (picker.current) picker.current.value = "";
    }
  }

  return (
    <div className="rounded-sm border border-dashed border-line-strong bg-tile/60 p-3">
      <input ref={hidden} type="hidden" name="attachmentId" value={attachmentId} />
      <input ref={picker} type="file" accept="image/*,application/pdf" className="sr-only" tabIndex={-1} onChange={(e) => onPick(e.target.files?.[0])} />
      <div className="flex flex-wrap items-center gap-3">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="صورة الإيصال" className="size-12 rounded-sm border border-line object-cover" />
        ) : (
          <span className="flex size-12 items-center justify-center rounded-sm bg-surface-2 text-ink-3">
            {attachmentId ? <Paperclip size={18} /> : <Camera size={18} />}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            {aiEnabled && <Sparkles size={14} className="text-accent" aria-hidden />}
            {attachmentId ? "الإيصال مرفق" : aiEnabled ? "صوّر الإيصال وتُملأ الحقول تلقائياً" : "إرفاق صورة الإيصال"}
          </p>
          {message ? (
            <p className={state === "error" ? "text-xs text-danger" : "text-xs leading-relaxed text-ink-2"} role={state === "error" ? "alert" : "status"}>
              {message}
            </p>
          ) : existingId ? (
            <a href={`/attachments/${existingId}`} target="_blank" rel="noreferrer" className="text-xs text-primary-ink hover:underline">
              عرض الإيصال المرفق
            </a>
          ) : (
            <p className="text-xs text-ink-3">صورة أو PDF، ويبقى إثباتاً مع المصروف.</p>
          )}
        </div>
        {attachmentId ? (
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="إزالة المرفق"
            onClick={() => {
              setAttachmentId("");
              setPreview(null);
              setMessage(null);
              setState("idle");
            }}
          >
            <X size={16} />
          </button>
        ) : (
          <button type="button" className="btn btn-secondary btn-sm" disabled={state === "busy"} onClick={() => picker.current?.click()}>
            {state === "busy" ? <LoaderCircle size={15} className="animate-spin" /> : <Camera size={15} />}
            {state === "busy" ? "لحظة…" : "اختيار"}
          </button>
        )}
      </div>
    </div>
  );
}
