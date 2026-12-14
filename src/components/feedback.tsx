"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck, Info, LoaderCircle, X } from "lucide-react";
import { cx } from "./ui";

// إشعارات عابرة ونافذة تأكيد داخل التطبيق، بدل نوافذ المتصفح (alert/confirm) التي لا تتبع الهوية ولا الاتجاه.

type Tone = "success" | "error" | "info";
type ToastAction = { label: string; run: () => void | Promise<void> };
type ToastOptions = { tone?: Tone; action?: ToastAction; duration?: number };
type Toast = {
  id: number;
  message: string;
  tone: Tone;
  action?: ToastAction;
  duration: number;
};

export type ConfirmOptions = {
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
};

type Feedback = {
  toast: (message: string, options?: ToastOptions) => void;
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
};

const FeedbackContext = createContext<Feedback | null>(null);

/** خارج المزوّد (صفحات الدخول والعرض العام) يرجع إلى سلوك المتصفح دون أن ينكسر شيء. */
const fallback: Feedback = {
  toast: (message, options) => {
    if (options?.tone === "error") window.alert(message);
  },
  confirm: async (options) => window.confirm(typeof options === "string" ? options : options.title),
};

export function useToast() {
  return (useContext(FeedbackContext) ?? fallback).toast;
}

export function useConfirm() {
  return (useContext(FeedbackContext) ?? fallback).confirm;
}

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info } as const;

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(false);
  const Icon = ICONS[toast.tone];

  useEffect(() => {
    if (paused || busy) return;
    const timer = window.setTimeout(onDismiss, toast.duration);
    return () => window.clearTimeout(timer);
  }, [paused, busy, toast.duration, onDismiss]);

  return (
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      className="toast"
      data-tone={toast.tone}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <Icon size={18} className="toast-icon shrink-0" aria-hidden />
      <p className="min-w-0 flex-1 text-sm leading-relaxed">{toast.message}</p>
      {toast.action && (
        <button
          type="button"
          className="toast-action"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await toast.action!.run();
            } finally {
              onDismiss();
            }
          }}
        >
          {busy && <LoaderCircle size={14} className="animate-spin" aria-hidden />}
          {toast.action.label}
        </button>
      )}
      <button type="button" className="toast-close" onClick={onDismiss} aria-label="إغلاق الإشعار">
        <X size={15} />
      </button>
    </div>
  );
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pending, setPending] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const regionRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const toast = useCallback<Feedback["toast"]>((message, options = {}) => {
    const id = nextId.current++;
    const duration = options.duration ?? (options.action ? 9000 : options.tone === "error" ? 7000 : 4000);
    // ثلاثة على الأكثر: الأقدم يفسح للأحدث.
    setToasts((list) => [
      ...list.slice(-2),
      {
        id,
        message,
        tone: options.tone ?? "success",
        action: options.action,
        duration,
      },
    ]);
  }, []);

  const confirm = useCallback<Feedback["confirm"]>((options) => {
    resolver.current?.(false);
    setPending(typeof options === "string" ? { title: options } : options);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setPending(null);
  }, []);

  useEffect(() => {
    if (pending && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, [pending]);

  // الإشعارات في الطبقة العليا (popover) لتظهر فوق النوافذ المفتوحة أيضاً.
  useEffect(() => {
    const region = regionRef.current;
    if (!region || typeof region.showPopover !== "function") return;
    const open = region.matches(":popover-open");
    if (toasts.length && !open) region.showPopover();
    else if (!toasts.length && open) region.hidePopover();
    else if (toasts.length && open) {
      // أعد رفعها فوق نافذة فُتحت بعدها.
      region.hidePopover();
      region.showPopover();
    }
  }, [toasts]);

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <div ref={regionRef} popover="manual" className="toast-region no-print" aria-live="polite">
        {toasts.map((t) => (
          <ToastItem key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
      {pending && (
        <dialog
          ref={dialogRef}
          className="modal modal-confirm"
          aria-labelledby="confirm-title"
          onClose={() => settle(dialogRef.current?.returnValue === "ok")}
          onClick={(e) => {
            if (e.target === e.currentTarget) dialogRef.current?.close("cancel");
          }}
        >
          <form method="dialog" className="p-5">
            <h2 id="confirm-title" className="text-base font-bold leading-relaxed text-ink-strong">
              {pending.title}
            </h2>
            {pending.body && <div className="mt-1.5 text-sm leading-relaxed text-ink-2">{pending.body}</div>}
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="submit" value="ok" className={cx("btn min-w-24", pending.danger ? "btn-danger" : "btn-primary")} autoFocus>
                {pending.confirmLabel ?? "تأكيد"}
              </button>
              <button type="submit" value="cancel" className="btn btn-ghost">
                إلغاء
              </button>
            </div>
          </form>
        </dialog>
      )}
    </FeedbackContext.Provider>
  );
}
