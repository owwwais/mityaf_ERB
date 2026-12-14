"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, Copy, Eye, Link2, LoaderCircle, MessageCircle, Unlink } from "lucide-react";
import { useConfirm } from "@/components/feedback";
import { createShareLink, revokeShareLink } from "../actions";

export type ShareInfo = {
  url: string | null;
  viewCount: number;
  lastViewedAt: string | null;
  acceptedByName: string | null;
  acceptedAt: string | null;
};

const when = (iso: string) =>
  new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" }).format(
    new Date(iso),
  );

/** رابط العرض للعميل: إنشاؤه ونسخه وإرساله بواتساب، ومتى فتحه العميل. */
export function SharePanel({
  quoteId,
  share,
  clientName,
  disabled,
  beforeCreate,
}: {
  quoteId: string;
  share: ShareInfo;
  clientName: string | null;
  disabled: boolean;
  /** فحص قبل إنشاء الرابط؛ false يلغي الإنشاء. */
  beforeCreate?: () => Promise<boolean>;
}) {
  const router = useRouter();
  const ask = useConfirm();
  const [pending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = (action: () => Promise<{ ok: boolean; message?: string }>) =>
    startTransition(async () => {
      setError(null);
      const res = await action();
      if (!res.ok) setError(res.message ?? "تعذّر التنفيذ");
      router.refresh();
    });

  if (share.acceptedByName) {
    return (
      <p className="rounded-sm border border-success/30 bg-success-soft px-3 py-2 text-[13px] leading-relaxed">
        <Check size={14} className="me-1 inline text-success" aria-hidden />
        قبِله <strong>{share.acceptedByName}</strong> من الرابط{share.acceptedAt ? ` · ${when(share.acceptedAt)}` : ""}
      </p>
    );
  }

  if (!share.url) {
    return (
      <>
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={pending || disabled}
          onClick={async () => {
            if (beforeCreate && !(await beforeCreate())) return;
            run(() => createShareLink(quoteId));
          }}
        >
          {pending ? <LoaderCircle size={16} className="animate-spin" /> : <Link2 size={16} />}
          إنشاء رابط للعميل
        </button>
        <p className="text-xs leading-relaxed text-ink-3">يفتحه العميل بلا حساب، ويرى النطاق والسعر، ويوافق منه مباشرة.</p>
        {error && <p className="text-xs text-danger">{error}</p>}
      </>
    );
  }

  const message = `${clientName ? `مرحباً ${clientName}، ` : "مرحباً، "}هذا عرض السعر من مطياف، ويمكنك الموافقة عليه من الرابط نفسه:\n${share.url}`;
  return (
    <div className="space-y-2">
      <label className="label mb-1" htmlFor="share-url">
        رابط العميل
      </label>
      <div className="flex gap-1.5">
        <input id="share-url" readOnly dir="ltr" value={share.url} className="input input-sm min-w-0 flex-1 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="btn btn-secondary btn-sm h-9"
          onClick={async () => {
            await navigator.clipboard.writeText(share.url!);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
        >
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? "نُسخ" : "نسخ"}
        </button>
      </div>
      <div className="flex gap-1.5">
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className="btn btn-secondary btn-sm flex-1">
          <MessageCircle size={15} /> إرسال بواتساب
        </a>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={pending}
          onClick={async () => {
            const ok = await ask({ title: "إيقاف رابط العرض؟", body: "من لديه الرابط لن يرى العرض بعد الآن. يمكنك إنشاء رابط جديد لاحقاً.", confirmLabel: "إيقاف", danger: true });
            if (ok) run(() => revokeShareLink(quoteId));
          }}
        >
          <Unlink size={15} /> إيقاف
        </button>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-ink-3">
        <Eye size={13} aria-hidden />
        {share.viewCount > 0 ? `فتحه العميل ${share.viewCount === 1 ? "مرة واحدة" : share.viewCount === 2 ? "مرتين" : `${share.viewCount} مرات`}، آخرها ${when(share.lastViewedAt!)}` : "لم يفتحه العميل بعد"}
      </p>
      <p className="text-xs leading-relaxed text-ink-3">أي تعديل تحفظه على العرض يظهر في الرابط فوراً.</p>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
