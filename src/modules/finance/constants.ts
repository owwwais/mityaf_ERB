export const METHODS = {
  transfer: "تحويل بنكي",
  card: "بطاقة",
  cash: "نقداً",
  other: "أخرى",
} as const;
export type Method = keyof typeof METHODS;
export const METHOD_KEYS = Object.keys(METHODS) as [Method, ...Method[]];

export const PAYMENT_KINDS = {
  down_payment: "دفعة مقدمة",
  milestone: "دفعة مرحلية",
  final: "دفعة نهائية",
  subscription: "اشتراك شهري",
  other: "أخرى",
} as const;
export type PaymentKind = keyof typeof PAYMENT_KINDS;
export const PAYMENT_KIND_KEYS = Object.keys(PAYMENT_KINDS) as [PaymentKind, ...PaymentKind[]];

export const CYCLES = {
  monthly: { label: "شهري", perYear: 12 },
  quarterly: { label: "ربع سنوي", perYear: 4 },
  yearly: { label: "سنوي", perYear: 1 },
} as const;
export type Cycle = keyof typeof CYCLES;
export const CYCLE_KEYS = Object.keys(CYCLES) as [Cycle, ...Cycle[]];

export const annualize = (amount: number, cycle: Cycle) => amount * CYCLES[cycle].perYear;

export const toOptions = (map: Record<string, string>) => Object.entries(map).map(([value, label]) => ({ value, label }));

export const TREASURY_LABEL = "خزينة الشركة";

/** عملات الفواتير الشائعة لشركة سعودية تشتري أدوات واشتراكات من الخارج. المبلغ يُحفظ بالريال دائماً. */
export const CURRENCIES = {
  SAR: { label: "ريال سعودي", short: "ر.س" },
  USD: { label: "دولار أمريكي", short: "$" },
  EUR: { label: "يورو", short: "€" },
  GBP: { label: "جنيه إسترليني", short: "£" },
  AED: { label: "درهم إماراتي", short: "د.إ" },
} as const;
export type Currency = keyof typeof CURRENCIES;
export const CURRENCY_KEYS = Object.keys(CURRENCIES) as [Currency, ...Currency[]];
export const FOREIGN_CURRENCIES = CURRENCY_KEYS.filter((c) => c !== "SAR");
/** الدولار مربوط بالريال رسمياً عند 3.75. */
export const DEFAULT_FX: Record<string, number> = { USD: 3.75, EUR: 4.05, GBP: 4.75, AED: 1.02 };

export const EXPENSE_TABS = [
  { href: "/expenses", label: "سجل المصروفات" },
  { href: "/expenses/recurring", label: "التكاليف المتكررة" },
  { href: "/expenses/import", label: "كشف البنك" },
];

export const CONTRIBUTION_KINDS = {
  cash: "مال مدفوع",
  asset: "أصل",
  other: "أخرى",
} as const;
export type ContributionKindKey = keyof typeof CONTRIBUTION_KINDS;
export const CONTRIBUTION_KIND_KEYS = Object.keys(CONTRIBUTION_KINDS) as [ContributionKindKey, ...ContributionKindKey[]];

export const PARTNER_TABS = [
  { href: "/partners", label: "التسوية" },
  { href: "/partners/contributions", label: "مساهمات المؤسسين" },
];
