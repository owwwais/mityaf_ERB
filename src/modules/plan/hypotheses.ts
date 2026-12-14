// فرضيات خطة Notion تُقاس من بيانات النظام: منطق خالص مغطّى بالاختبارات.
// النص والمعايير منقولة من تبويب «فرضيات يجب اختبارها» ولوحة المؤشرات الأسبوعية.

import type { Tone } from "../../components/ui";

export type HypothesisKey = "pain" | "price" | "capacity" | "products" | "invoice" | "margin" | "conversion";
export type HypothesisStatus = "untested" | "testing" | "met" | "not_met";

export const HYPOTHESIS_STATUSES: Record<HypothesisStatus, { label: string; tone: Tone }> = {
  untested: { label: "لم تُختبر بعد", tone: "neutral" },
  testing: { label: "قيد الاختبار", tone: "info" },
  met: { label: "ثبتت", tone: "success" },
  not_met: { label: "لم تثبت", tone: "danger" },
};

export const HYPOTHESIS_RULES = {
  interviews: 10,
  painConfirmations: 7,
  priceAcceptances: 2,
  priceQuotes: 3,
  overrunPct: 20,
  productSavingPct: 30,
  invoiceSample: 10,
  invoiceYes: 5,
  marginPct: 30,
  conversionPct: 30,
  conversionHighPct: 60,
  conversionSample: 5,
} as const;

export type HypothesisDef = { key: HypothesisKey; title: string; test: string; criterion: string; why: string; where: string };

export const HYPOTHESES: HypothesisDef[] = [
  {
    key: "pain",
    title: "المنشأة الصغيرة تشعر بألم الإدارة اليدوية وتضعه ضمن أولوياتها هذا العام",
    test: "10 مقابلات مع أصحاب منشآت من شبكة المؤسس التجاري",
    criterion: "7 يؤكدون أن الطريقة الحالية تكلفهم وقتاً أو مالاً يمكن تقديره",
    why: "حد 70٪ يفصل بين مشكلة حقيقية ومجاملة من معارف.",
    where: "سجّل كل مقابلة من زر «سجّل مقابلة» أو من بطاقة العميل.",
  },
  {
    key: "price",
    title: "العميل مستعد للدفع بسعرنا لا بسعر رمزي",
    test: "عرض سعر مكتوب لثلاث منشآت مع طلب دفعة مقدمة 50٪",
    criterion: "موافقتان مع دفعة مقدمة محوّلة فعلاً",
    why: "من يمدح الفكرة ولا يدفع مقدماً لم يوافق فعلاً.",
    where: "تُقاس من العروض المرسلة والدفعات المسجّلة على مشاريعها.",
  },
  {
    key: "capacity",
    title: "نستطيع التسليم ضمن 10–20 ساعة أسبوعياً لكل طرف",
    test: "تنفيذ أول مشروع بنطاق محدود مع تسجيل الساعات الفعلية",
    criterion: "التسليم في الموعد دون تجاوز الساعات المقدّرة بأكثر من 20٪",
    why: "تجاوز 20٪ يعني أن المشكلة في التقدير لا في التنفيذ، وهذا يفسد التسعير كله.",
    where: "تُقاس من المشاريع المسلّمة: ساعاتها المسجّلة وموعد تسليمها.",
  },
  {
    key: "products",
    title: "التخصيص من منتجاتنا الجاهزة أسرع فعلاً من البناء من الصفر",
    test: "مقارنة زمن مشروع مبني على منتج قائم بآخر من الصفر في الخدمة نفسها",
    criterion: "توفير 30٪ من زمن التنفيذ على الأقل",
    why: "الحد الذي يبرر الاستثمار في منتجات جاهزة وصيانتها.",
    where: "علّم المشروع «مبني على منتج جاهز» في نموذجه.",
  },
  {
    key: "invoice",
    title: "غياب الفاتورة النظامية يعطّل إغلاق الصفقات",
    test: "سؤال كل عميل محتمل: هل تحتاج فاتورة ضريبية؟",
    criterion: "إذا أجاب 5 من 10 بنعم، تصبح الفوترة أولوية فورية",
    why: "المنشآت النظامية تحتاج فاتورة ضريبية لإثبات المصروف.",
    where: "سجّل الإجابة في المقابلة أو في بطاقة العميل.",
  },
  {
    key: "margin",
    title: "نستطيع تقديم الحل بتكلفة تترك هامشاً معقولاً",
    test: "حساب تكلفة المشروع بالساعات والاستضافة والأدوات",
    criterion: "هامش لا يقل عن 30٪ بعد احتساب وقت المؤسسين",
    why: "إن لم يبقَ شيء بعد وقتكما بسعر حقيقي، فأنتم تشترون وظيفة ثانية لا تبنون شركة.",
    where: "تُقاس من المشاريع المسلّمة: سعرها مقابل ساعاتها بتكلفتها المحمّلة ومصروفاتها المباشرة.",
  },
  {
    key: "conversion",
    title: "ثلث العروض المرسلة يتحوّل إلى عقود",
    test: "متابعة كل عرض مرسل حتى القبول أو الرفض",
    criterion: "30٪ من العرض إلى العقد، وفوق 60٪ يعني غالباً أنكم تبيعون بأرخص مما تستحقون",
    why: "إن قلّ عن ذلك فالخلل في التسعير أو في اختيار العميل.",
    where: "تُقاس من العروض المقبولة والمرفوضة والمنتهية.",
  },
];

export type QuoteOutcome = "pending" | "accepted" | "rejected" | "expired";

/** مآل عرض غير مسودة: المرسل الذي انتهت صلاحيته دون رد يُعدّ منتهياً. */
export function quoteOutcome(status: string, validUntil: string | null, today: string): QuoteOutcome {
  if (status === "accepted") return "accepted";
  if (status === "rejected") return "rejected";
  return validUntil && validUntil < today ? "expired" : "pending";
}

/** احتمال قبول عرض مرسل: معدل التحويل الفعلي متى كان له عيّنة كافية، وإلا هدف الخطة. */
export function acceptanceProbability(outcomes: QuoteOutcome[]): { probability: number; fromHistory: boolean; closed: number } {
  const closed = outcomes.filter((o) => o !== "pending");
  if (closed.length < HYPOTHESIS_RULES.conversionSample) return { probability: HYPOTHESIS_RULES.conversionPct / 100, fromHistory: false, closed: closed.length };
  return { probability: closed.filter((o) => o === "accepted").length / closed.length, fromHistory: true, closed: closed.length };
}

export type HypothesisData = {
  /** إجابات المقابلات: هل أكّد الألم؟ (فارغ = قوبل ولم تُسجَّل الإجابة) */
  interviews: (boolean | null)[];
  /** «هل تحتاج فاتورة ضريبية؟» لمن سُئل فقط. */
  invoiceAnswers: boolean[];
  /** العروض غير المسودة. downPaid: دُفعت دفعتها المقدمة على مشروعها. */
  quotes: { outcome: QuoteOutcome; downPaid: boolean }[];
  /** المشاريع المقطوعة المسلّمة أو المغلقة. */
  delivered: {
    serviceId: string | null;
    basedOnProduct: boolean;
    estimatedHours: number;
    hours: number;
    /** فارغ = لا موعد أو لا تاريخ تسليم مسجّل. */
    onTime: boolean | null;
    price: number;
    cost: number;
  }[];
};

export type HypothesisResult = {
  key: HypothesisKey;
  status: HypothesisStatus;
  /** ما تقوله البيانات الآن، بجملة. */
  measure: string;
  progress?: { value: number; target: number; label: string };
  note?: string;
};

const R = HYPOTHESIS_RULES;
const round = (n: number) => Math.round(n);

function sampleStatus(n: number, yes: number, opts: { sample: number; need: number }): HypothesisStatus {
  if (n === 0) return "untested";
  if (n >= opts.sample) return yes / n >= opts.need / opts.sample ? "met" : "not_met";
  if (yes >= opts.need) return "met";
  if (n - yes > opts.sample - opts.need) return "not_met";
  return "testing";
}

function pain(d: HypothesisData): HypothesisResult {
  const answered = d.interviews.filter((x): x is boolean => x != null);
  const yes = answered.filter(Boolean).length;
  const unanswered = d.interviews.length - answered.length;
  const status = sampleStatus(answered.length, yes, { sample: R.interviews, need: R.painConfirmations });
  return {
    key: "pain",
    status,
    measure: answered.length ? `أكّدوا أن طريقتهم الحالية تكلفهم: ${yes} من ${answered.length}` : "لم تُسجَّل مقابلة بعد",
    progress: { value: d.interviews.length, target: R.interviews, label: "المقابلات" },
    note: unanswered ? `مقابلات بلا إجابة مسجّلة عن الألم: ${unanswered}.` : undefined,
  };
}

function price(d: HypothesisData): HypothesisResult {
  const successes = d.quotes.filter((q) => q.outcome === "accepted" && q.downPaid).length;
  const failures = d.quotes.filter((q) => q.outcome === "rejected" || q.outcome === "expired").length;
  const awaitingPayment = d.quotes.filter((q) => q.outcome === "accepted" && !q.downPaid).length;
  const status: HypothesisStatus =
    successes >= R.priceAcceptances ? "met" : successes + failures >= R.priceQuotes ? "not_met" : d.quotes.length ? "testing" : "untested";
  return {
    key: "price",
    status,
    measure: d.quotes.length
      ? `عروض قُبلت ودُفع مقدّمها: ${successes} من ${d.quotes.length}${failures ? ` · رُفض أو انتهى: ${failures}` : ""}`
      : "لم يُرسل عرض بعد",
    progress: { value: successes, target: R.priceAcceptances, label: "القبول المدفوع" },
    note: awaitingPayment ? `عروض مقبولة تنتظر دفعتها المقدمة: ${awaitingPayment}. لا تُحتسب حتى تُحوَّل.` : undefined,
  };
}

function capacity(d: HypothesisData): HypothesisResult {
  const rows = d.delivered.filter((p) => p.estimatedHours > 0);
  const overrun = (p: (typeof rows)[number]) => ((p.hours - p.estimatedHours) / p.estimatedHours) * 100;
  const passes = rows.filter((p) => overrun(p) <= R.overrunPct && p.onTime !== false).length;
  const unknownDate = rows.filter((p) => p.onTime == null).length;
  const avg = rows.length ? rows.reduce((s, p) => s + overrun(p), 0) / rows.length : 0;
  const status: HypothesisStatus = rows.length === 0 ? "untested" : passes * 2 > rows.length ? "met" : "not_met";
  return {
    key: "capacity",
    status,
    measure: rows.length
      ? `سُلّمت في موعدها دون تجاوز ${R.overrunPct}٪: ${passes} من ${rows.length} · متوسط فرق الساعات ${avg >= 0 ? "+" : ""}${round(avg)}٪`
      : "لم يُسلَّم مشروع له ساعات مقدّرة بعد",
    note: unknownDate ? `مشاريع بلا موعد أو تاريخ تسليم: ${unknownDate}. حُكم عليها بالساعات وحدها.` : undefined,
  };
}

function products(d: HypothesisData): HypothesisResult {
  const byService = new Map<string, { product: number[]; scratch: number[] }>();
  for (const p of d.delivered) {
    if (!p.serviceId || p.hours <= 0) continue;
    const g = byService.get(p.serviceId) ?? { product: [], scratch: [] };
    (p.basedOnProduct ? g.product : g.scratch).push(p.hours);
    byService.set(p.serviceId, g);
  }
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const ratios = [...byService.values()].filter((g) => g.product.length && g.scratch.length).map((g) => mean(g.product) / mean(g.scratch));
  const anyProduct = d.delivered.some((p) => p.basedOnProduct);
  if (!ratios.length) {
    return {
      key: "products",
      status: anyProduct ? "testing" : "untested",
      measure: anyProduct ? "يلزم مشروع مسلَّم من الصفر في الخدمة نفسها للمقارنة" : "لم يُسلَّم مشروع مبني على منتج جاهز بعد",
    };
  }
  const saving = (1 - mean(ratios)) * 100;
  return {
    key: "products",
    status: saving >= R.productSavingPct ? "met" : "not_met",
    measure: `مشاريع المنتجات الجاهزة أخذت ${round(100 - saving)}٪ من ساعات مثيلاتها من الصفر: توفير ${round(saving)}٪`,
    note: ratios.length === 1 ? "مقارنة في خدمة واحدة: نمط أولي لا حكم نهائي." : `متوسط المقارنة في الخدمات: ${ratios.length}.`,
  };
}

function invoice(d: HypothesisData): HypothesisResult {
  const yes = d.invoiceAnswers.filter(Boolean).length;
  const status = sampleStatus(d.invoiceAnswers.length, yes, { sample: R.invoiceSample, need: R.invoiceYes });
  return {
    key: "invoice",
    status,
    measure: d.invoiceAnswers.length ? `يحتاجون فاتورة ضريبية: ${yes} من ${d.invoiceAnswers.length}` : "لم يُسأل أحد بعد",
    progress: { value: d.invoiceAnswers.length, target: R.invoiceSample, label: "الإجابات" },
    note: status === "met" ? "الفوترة النظامية أولوية فورية." : undefined,
  };
}

function margin(d: HypothesisData): HypothesisResult {
  const rows = d.delivered.filter((p) => p.price > 0);
  if (!rows.length) return { key: "margin", status: "untested", measure: "لم يُسلَّم مشروع بسعر بعد" };
  const revenue = rows.reduce((s, p) => s + p.price, 0);
  const cost = rows.reduce((s, p) => s + p.cost, 0);
  const m = ((revenue - cost) / revenue) * 100;
  return {
    key: "margin",
    status: m >= R.marginPct ? "met" : "not_met",
    measure: `الهامش الفعلي ${round(m)}٪ بعد احتساب وقتكما بتكلفته الحقيقية · المشاريع المسلّمة: ${rows.length}`,
  };
}

function conversion(d: HypothesisData): HypothesisResult {
  const accepted = d.quotes.filter((q) => q.outcome === "accepted").length;
  const closed = d.quotes.filter((q) => q.outcome !== "pending").length;
  if (!closed) return { key: "conversion", status: d.quotes.length ? "testing" : "untested", measure: d.quotes.length ? "لم يُحسم أي عرض بعد" : "لم يُرسل عرض بعد" };
  const rate = (accepted / closed) * 100;
  const status: HypothesisStatus = closed < R.conversionSample ? "testing" : rate >= R.conversionPct ? "met" : "not_met";
  return {
    key: "conversion",
    status,
    measure: `${round(rate)}٪ من العروض المحسومة (قُبل ${accepted} من ${closed})`,
    progress: { value: closed, target: R.conversionSample, label: "العروض المحسومة" },
    note: rate > R.conversionHighPct && closed >= R.conversionSample ? "أعلى من 60٪: قد تبيعون بأرخص مما تستحقون." : undefined,
  };
}

export function evaluateHypotheses(d: HypothesisData): HypothesisResult[] {
  return [pain(d), price(d), capacity(d), products(d), invoice(d), margin(d), conversion(d)];
}
