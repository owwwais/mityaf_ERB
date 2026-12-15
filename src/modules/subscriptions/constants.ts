import type { Tone } from "@/components/ui";

export const SUBSCRIPTION_STATUSES = {
  trial: { label: "تجربة", tone: "info" as Tone },
  active: { label: "فعّال", tone: "success" as Tone },
  paused: { label: "موقوف مؤقتاً", tone: "warning" as Tone },
  cancelled: { label: "ملغى", tone: "neutral" as Tone },
} as const;
export type SubscriptionStatusKey = keyof typeof SUBSCRIPTION_STATUSES;
export const SUBSCRIPTION_STATUS_KEYS = Object.keys(SUBSCRIPTION_STATUSES) as [SubscriptionStatusKey, ...SubscriptionStatusKey[]];

export const BILLING_STATES = {
  overdue: { label: "متأخر", tone: "danger" as Tone },
  due_soon: { label: "يستحق قريباً", tone: "info" as Tone },
  ok: { label: "مدفوع", tone: "success" as Tone },
  trial: { label: "في التجربة", tone: "info" as Tone },
  inactive: { label: "لا فوترة", tone: "neutral" as Tone },
} as const;

export const SUB_CYCLES = { monthly: "شهري", yearly: "سنوي" } as const;
