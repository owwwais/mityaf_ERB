// محرك التسعير — منطق خالص يعمل في المتصفح (معاينة حيّة) وعلى الخادم (الحفظ).
//
// الفكرة في ثلاث خطوات:
//   1) نموذج التكلفة: كم تكلّفنا الساعة القابلة للفوترة فعلاً؟
//        = سعر وقت الشريك الحقيقي ÷ نسبة الساعات القابلة للفوترة
//        + (التكاليف التشغيلية السنوية ÷ الساعات القابلة للفوترة سنوياً)
//   2) تكلفة المشروع: ساعاته (مع هامش مخاطرة) × تكلفة الساعة + تكاليفه المباشرة.
//   3) السعر: التكلفة ÷ (1 − هامش الربح) مع تعديلات الاستعجال وضغط العمل والخصم،
//      ثم تُضاف قيمة المنتج الجاهز إن بُني المشروع على أحد منتجاتنا.

import { distribute, type Distribution, type DistributionRules, type PartnerShare } from "../finance/distribution";

// ───────────────────────── نموذج التكلفة ─────────────────────────

export type PartnerCapacity = { id: string; name: string; weeklyHours: number; hourlyCost: number };

export type CostModelInput = {
  annualOperatingCost: number;
  partners: PartnerCapacity[];
  workingWeeks: number;
  utilizationPct: number;
};

export type PartnerCost = PartnerCapacity & {
  annualHours: number;
  billableHours: number;
  /** تكلفة وقته محمّلةً بالساعات غير القابلة للفوترة (بيع، إدارة، تطوير منتجات). */
  laborPerHour: number;
  /** تكلفة ساعته كاملة: وقته + نصيبها من التكاليف التشغيلية. */
  loadedPerHour: number;
};

export type CostModel = {
  annualOperatingCost: number;
  workingWeeks: number;
  utilizationPct: number;
  annualHours: number;
  billableHours: number;
  weeklyBillableHours: number;
  overheadPerHour: number;
  annualLaborCost: number;
  annualTotalCost: number;
  blendedLaborPerHour: number;
  /** سعر التعادل للساعة: تحته نخسر. */
  breakEvenRate: number;
  partners: PartnerCost[];
};

const safeDiv = (a: number, b: number) => (b > 0 ? a / b : 0);
export const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildCostModel(input: CostModelInput): CostModel {
  const utilization = Math.min(Math.max(input.utilizationPct, 1), 100) / 100;
  const base = input.partners.map((p) => {
    const annualHours = p.weeklyHours * input.workingWeeks;
    return { ...p, annualHours, billableHours: annualHours * utilization };
  });
  const annualHours = base.reduce((s, p) => s + p.annualHours, 0);
  const billableHours = base.reduce((s, p) => s + p.billableHours, 0);
  const overheadPerHour = safeDiv(input.annualOperatingCost, billableHours);
  const annualLaborCost = base.reduce((s, p) => s + p.annualHours * p.hourlyCost, 0);
  const blendedLaborPerHour = safeDiv(annualLaborCost, billableHours);

  return {
    annualOperatingCost: input.annualOperatingCost,
    workingWeeks: input.workingWeeks,
    utilizationPct: utilization * 100,
    annualHours,
    billableHours,
    weeklyBillableHours: safeDiv(billableHours, input.workingWeeks),
    overheadPerHour,
    annualLaborCost,
    annualTotalCost: annualLaborCost + input.annualOperatingCost,
    blendedLaborPerHour,
    breakEvenRate: blendedLaborPerHour + overheadPerHour,
    partners: base.map((p) => {
      const laborPerHour = p.hourlyCost / utilization;
      return { ...p, laborPerHour, loadedPerHour: laborPerHour + overheadPerHour };
    }),
  };
}

/** السعر المطلوب للساعة لتحقيق هامش معيّن فوق سعر التعادل. */
export function rateForMargin(model: CostModel, marginPct: number): number {
  return priceForMargin(model.breakEvenRate, marginPct);
}

export function priceForMargin(cost: number, marginPct: number): number {
  const m = Math.min(Math.max(marginPct, 0), 90) / 100;
  return cost / (1 - m);
}

// ───────────────────────── ضغط العمل ─────────────────────────

export type Workload = {
  /** الساعات المتبقية الملتزم بها في المشاريع الجارية. */
  committedHours: number;
  weeklyBillableHours: number;
  backlogWeeks: number;
  suggestedLoadPct: number;
  level: "free" | "normal" | "busy" | "full";
};

/** كلما امتلأ الجدول ارتفعت قيمة الساعة المتبقية: علاوة ندرة مقترحة. */
export function assessWorkload(committedHours: number, weeklyBillableHours: number): Workload {
  const backlogWeeks = safeDiv(committedHours, weeklyBillableHours);
  let suggestedLoadPct = 0;
  let level: Workload["level"] = "free";
  if (backlogWeeks >= 8) {
    suggestedLoadPct = 20;
    level = "full";
  } else if (backlogWeeks >= 4) {
    suggestedLoadPct = 10;
    level = "busy";
  } else if (backlogWeeks >= 2) {
    suggestedLoadPct = 5;
    level = "normal";
  }
  return { committedHours, weeklyBillableHours, backlogWeeks, suggestedLoadPct, level };
}

// ───────────────────────── تسعير المشروع ─────────────────────────

export type QuoteItem = {
  title: string;
  hours: number;
  partnerId: string | null;
  /** كيف نعرف أن هذا البند انتهى؟ يظهر للعميل تحت البند. */
  acceptance?: string;
};
export type DirectCost = { title: string; amount: number };

/** قالب خدمة: بنود العرض ونطاقه المعتاد، يُحفظ من عرض جيد ويبدأ منه العرض التالي. */
export type ServiceTemplate = {
  items: QuoteItem[];
  directCosts: DirectCost[];
  riskPct: number | null;
  scopeIncluded: string;
  scopeExcluded: string;
  /** رقم العرض الذي حُفظ منه. */
  savedFrom: string;
  savedAt: string;
};

export type QuoteInput = {
  /** مقطوع لمرة واحدة، أو باقة شهرية (الساعات والتكاليف تُدخل للشهر الواحد). */
  billing: "one_time" | "monthly";
  projectType: "joint" | "individual";
  finderId: string | null;
  executorId: string | null;
  items: QuoteItem[];
  directCosts: DirectCost[];
  /** هامش مخاطرة يُضاف على الساعات المقدّرة. */
  riskPct: number;
  /** هامش الربح المستهدف من السعر. */
  marginPct: number;
  urgencyPct: number;
  loadPct: number;
  discountPct: number;
  /** قيمة المنتج الجاهز الذي يُبنى عليه المشروع (تضاف فوق سعر الساعات). */
  productValue: number;
  downPaymentPct: number;
  /** سعر نهائي يدوي يتجاوز المقترح. */
  manualPrice: number | null;
  /** إظهار سعر كل بند في نسخة العميل (الافتراضي نعم، كما يعد الموقع). */
  showItemPrices?: boolean;
};

export type PricingRules = DistributionRules & {
  minMarginPct: number;
  meterOpeningFee: number;
  meterHourlyRate: number;
  vatEnabled: boolean;
  vatPct: number;
  partnerShares: PartnerShare[];
};

export type QuoteWarning = { code: string; level: "danger" | "warning" | "info"; message: string };

export type QuoteResult = {
  baseHours: number;
  bufferedHours: number;
  laborCost: number;
  overheadCost: number;
  directCost: number;
  /** أرضية السعر: تحتها خسارة. */
  totalCost: number;
  /** سعر عملنا قبل أي تعديل: تكلفة الوقت والتشغيل ÷ (1 − الهامش). التكاليف المباشرة خارجه. */
  basePrice: number;
  urgencyAmount: number;
  loadAmount: number;
  discountAmount: number;
  productValue: number;
  /** المقترح بعد كل التعديلات، مقرَّباً. */
  suggestedPrice: number;
  finalPrice: number;
  profit: number;
  /** هامش عملنا: الربح ÷ (السعر − التكاليف المباشرة التي تمر بلا هامش). */
  marginPct: number;
  /** تكلفة كل بند (وقته وتشغيله) بترتيب البنود؛ أساس توزيع السعر عليها في نسخة العميل. */
  itemCosts?: number[];
  effectiveHourlyRate: number;
  /** ما تعطيه قاعدة «فتح العداد + سعر الساعة + قيمة المنتج» الحالية. */
  meterPrice: number;
  ladder: { floor: number; economy: number; recommended: number; premium: number };
  downPayment: number;
  vatAmount: number;
  totalWithVat: number;
  distribution: Distribution;
  /** عائد ساعة المنفّذ الفعلي بعد التوزيع — اختبار «هل اشترينا وظيفة ثانية؟». */
  takeHomePerHour: number;
  deliveryWeeks: number | null;
  capacitySharePct: number | null;
  warnings: QuoteWarning[];
};

/** يقرّب السعر للأعلى إلى رقم «نظيف» يُكتب في عرض سعر. */
export function roundPrice(x: number): number {
  if (!(x > 0)) return 0;
  const step = x < 1000 ? 10 : x < 10000 ? 50 : 100;
  return Math.ceil((x - 1e-9) / step) * step;
}

export function emptyQuoteInput(defaults: { marginPct: number; riskPct: number; downPaymentPct: number }): QuoteInput {
  return {
    billing: "one_time",
    projectType: "joint",
    finderId: null,
    executorId: null,
    items: [{ title: "", hours: 0, partnerId: null, acceptance: "" }],
    directCosts: [],
    riskPct: defaults.riskPct,
    marginPct: defaults.marginPct,
    urgencyPct: 0,
    loadPct: 0,
    discountPct: 0,
    productValue: 0,
    downPaymentPct: defaults.downPaymentPct,
    manualPrice: null,
    showItemPrices: true,
  };
}

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

export function computeQuote(
  input: QuoteInput,
  model: CostModel,
  rules: PricingRules,
  workload?: Pick<Workload, "committedHours" | "weeklyBillableHours">,
): QuoteResult {
  const risk = 1 + Math.max(input.riskPct, 0) / 100;
  const partnerCost = new Map(model.partners.map((p) => [p.id, p]));

  let baseHours = 0;
  let laborCost = 0;
  const itemCosts: number[] = [];
  for (const item of input.items) {
    const h = Math.max(item.hours || 0, 0);
    baseHours += h;
    const labor = (item.partnerId && partnerCost.get(item.partnerId)?.laborPerHour) || model.blendedLaborPerHour;
    laborCost += h * risk * labor;
    itemCosts.push(round2(h * risk * (labor + model.overheadPerHour)));
  }
  const bufferedHours = baseHours * risk;
  const overheadCost = bufferedHours * model.overheadPerHour;
  /** تكلفة عملنا: الوقت ونصيبه من التشغيل. عليها وحدها يُحسب الهامش. */
  const serviceCost = laborCost + overheadCost;
  /** ما يُدفع لطرف ثالث: يمر إلى السعر كما هو دون هامش ولا خصم ولا علاوة. */
  const directCost = input.directCosts.reduce((s, c) => s + Math.max(c.amount || 0, 0), 0);
  const totalCost = serviceCost + directCost;
  const productValue = Math.max(input.productValue || 0, 0);

  const adjust = (1 + Math.max(input.urgencyPct, 0) / 100) * (1 + Math.max(input.loadPct, 0) / 100);
  const tier = (marginPct: number) => roundPrice(priceForMargin(serviceCost, marginPct) * adjust + productValue + directCost);

  const basePrice = priceForMargin(serviceCost, input.marginPct);
  const urgencyAmount = (basePrice * Math.max(input.urgencyPct, 0)) / 100;
  const loadAmount = ((basePrice + urgencyAmount) * Math.max(input.loadPct, 0)) / 100;
  const beforeDiscount = basePrice + urgencyAmount + loadAmount + productValue;
  const discountAmount = (beforeDiscount * Math.min(Math.max(input.discountPct, 0), 100)) / 100;
  const hasWork = baseHours > 0 || directCost > 0 || productValue > 0;
  const suggestedPrice = hasWork ? roundPrice(beforeDiscount - discountAmount + directCost) : 0;

  const finalPrice = input.manualPrice != null && input.manualPrice >= 0 ? input.manualPrice : suggestedPrice;
  const profit = finalPrice - totalCost;
  const workRevenue = finalPrice - directCost;
  const marginPct = workRevenue > 0 ? (profit / workRevenue) * 100 : hasWork ? -100 : 0;
  const meterPrice = baseHours > 0 ? rules.meterOpeningFee + rules.meterHourlyRate * baseHours + productValue + directCost : 0;

  const distribution = distribute(
    finalPrice - directCost,
    { type: input.projectType, finderId: input.finderId, executorId: input.executorId },
    rules,
    rules.partnerShares,
  );
  const partnersTake = distribution.shares.reduce((s, x) => s + x.amount, 0);
  const takeHomePerHour = safeDiv(partnersTake, bufferedHours);

  const vatAmount = rules.vatEnabled ? (finalPrice * rules.vatPct) / 100 : 0;

  let deliveryWeeks: number | null = null;
  let capacitySharePct: number | null = null;
  if (workload && workload.weeklyBillableHours > 0 && baseHours > 0) {
    if (input.billing === "monthly") {
      capacitySharePct = (bufferedHours / (workload.weeklyBillableHours * 4.33)) * 100;
    } else {
      deliveryWeeks = (workload.committedHours + bufferedHours) / workload.weeklyBillableHours;
    }
  }

  const warnings: QuoteWarning[] = [];
  if (hasWork && finalPrice < totalCost - 0.5) {
    warnings.push({
      code: "BELOW_COST",
      level: "danger",
      message: `السعر أقل من التكلفة الحقيقية بـ ${fmt(totalCost - finalPrice)} — كل ساعة في هذا المشروع خسارة.`,
    });
  } else if (hasWork && finalPrice > 0 && marginPct < rules.minMarginPct - 0.05) {
    warnings.push({
      code: "LOW_MARGIN",
      level: "warning",
      message: `هامش عملنا ${marginPct.toFixed(0)}٪ أقل من الحد الأدنى المتفق عليه (${rules.minMarginPct}٪). التسعير تحت الحد يتطلب موافقة الطرفين.`,
    });
  }
  if (baseHours > 0 && meterPrice < totalCost) {
    warnings.push({
      code: "METER_BELOW_COST",
      level: "info",
      message: `قاعدة العداد الحالية تعطي ${fmt(meterPrice)} وهو أقل من التكلفة الحقيقية ${fmt(totalCost)}: وقتكما يُباع بأقل من قيمته.`,
    });
  }
  if (input.discountPct > 0 && hasWork && marginPct >= rules.minMarginPct && input.discountPct >= 25) {
    warnings.push({
      code: "DEEP_DISCOUNT",
      level: "info",
      message: "خصم كبير: اطلبوا مقابله شهادة عميل أو دراسة حالة مكتوبة في العرض.",
    });
  }
  if (capacitySharePct != null && capacitySharePct > 60) {
    warnings.push({
      code: "CAPACITY",
      level: "warning",
      message: `هذه الباقة تستهلك ${capacitySharePct.toFixed(0)}٪ من الطاقة الشهرية القابلة للفوترة. قبول ما يتجاوز الطاقة يتطلب موافقة الطرفين.`,
    });
  }
  if (deliveryWeeks != null && deliveryWeeks > 12) {
    warnings.push({
      code: "CAPACITY",
      level: "warning",
      message: `بالطاقة الحالية والمشاريع الجارية يحتاج التسليم نحو ${Math.ceil(deliveryWeeks)} أسبوعاً. فكّروا في تقليص النطاق أو الاستعانة بمستقل.`,
    });
  }

  return {
    baseHours: round2(baseHours),
    bufferedHours: round2(bufferedHours),
    laborCost: round2(laborCost),
    overheadCost: round2(overheadCost),
    directCost: round2(directCost),
    totalCost: round2(totalCost),
    basePrice: round2(basePrice),
    urgencyAmount: round2(urgencyAmount),
    loadAmount: round2(loadAmount),
    discountAmount: round2(discountAmount),
    productValue: round2(productValue),
    suggestedPrice,
    finalPrice: round2(finalPrice),
    profit: round2(profit),
    marginPct: round2(marginPct),
    itemCosts,
    effectiveHourlyRate: round2(safeDiv(finalPrice - directCost - productValue, baseHours)),
    meterPrice: round2(meterPrice),
    ladder: {
      floor: Math.ceil(totalCost),
      economy: tier(input.marginPct / 2),
      recommended: tier(input.marginPct),
      premium: tier(Math.min(input.marginPct + 15, 80)),
    },
    downPayment: round2((finalPrice * input.downPaymentPct) / 100),
    vatAmount: round2(vatAmount),
    totalWithVat: round2(finalPrice + vatAmount),
    distribution,
    takeHomePerHour: round2(takeHomePerHour),
    deliveryWeeks: deliveryWeeks == null ? null : round2(deliveryWeeks),
    capacitySharePct: capacitySharePct == null ? null : round2(capacitySharePct),
    warnings,
  };
}

// ───────────────────────── نسخة العميل ─────────────────────────

export type ClientLine = {
  kind: "item" | "product" | "cost" | "discount";
  title: string;
  amount: number;
  acceptance?: string;
};

/** يوزّع مبلغاً (بالهللات) على أوزان بطريقة الباقي الأكبر، فيبقى المجموع دقيقاً. */
function allocate(totalCents: number, weights: number[]): number[] {
  const sum = weights.reduce((s, w) => s + w, 0);
  if (sum <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (totalCents * w) / sum);
  const floors = raw.map((x) => Math.floor(x));
  let left = totalCents - floors.reduce((s, x) => s + x, 0);
  const order = raw.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r);
  for (let k = 0; left > 0 && k < order.length; k++, left--) floors[order[k].i] += 1;
  return floors;
}

/**
 * ما يراه العميل: كل بند بسعره، ثم الأساس الجاهز، ثم التكاليف الخارجية بالتكلفة، ثم الخصم.
 * المجموع يساوي السعر النهائي بالضبط، أياً كان السعر (مقترحاً أو يدوياً).
 */
export function clientBreakdown(input: QuoteInput, result: QuoteResult, productTitle: string): ClientLine[] {
  const cents = (n: number) => Math.round(n * 100);
  // تكلفة البنود محفوظة منذ هذا الإصدار؛ العروض الأقدم تُقسم بالساعات.
  const items = input.items
    .map((item, i) => ({ item, weight: result.itemCosts ? (result.itemCosts[i] ?? 0) : Math.max(item.hours || 0, 0) }))
    .filter(({ item, weight }) => item.title.trim() || weight > 0);
  const weights = items.map((x) => x.weight);

  const costs = input.directCosts.filter((c) => c.amount > 0);
  const costCents = costs.reduce((s, c) => s + cents(c.amount), 0);
  const productCents = cents(result.productValue);
  const workCents = cents(result.basePrice + result.urgencyAmount + result.loadAmount);
  const finalCents = cents(result.finalPrice);

  // متى كان السعر وبقية الأسطر بالريال الصحيح، تُعرض البنود بالريال الصحيح أيضاً.
  const unit = finalCents % 100 === 0 && costCents % 100 === 0 && productCents % 100 === 0 ? 100 : 1;
  // الخصم المعلن يظهر كما هو؛ فرق التقريب أو السعر اليدوي الأعلى يذهب إلى البنود، والأدنى يظهر خصماً.
  let discountCents = input.manualPrice == null ? -cents(result.discountAmount) : 0;
  let workTotal = finalCents - (productCents + costCents + discountCents);
  if (workTotal < workCents) {
    workTotal = workCents;
    discountCents = finalCents - (productCents + costCents + workTotal);
  }
  if (unit === 100) {
    workTotal = Math.round(workTotal / 100) * 100;
    discountCents = finalCents - (productCents + costCents + workTotal);
    if (discountCents > 0) {
      workTotal += discountCents;
      discountCents = 0;
    }
  }

  const lines: ClientLine[] = [];
  if (weights.some((w) => w > 0)) {
    const parts = allocate(Math.round(workTotal / unit), weights).map((x) => x * unit);
    items.forEach(({ item }, i) =>
      lines.push({ kind: "item", title: item.title.trim() || "بند", amount: parts[i] / 100, acceptance: item.acceptance?.trim() || undefined }),
    );
  } else if (workTotal > 0) {
    lines.push({ kind: "item", title: items[0]?.item.title.trim() || "أعمال التنفيذ", amount: workTotal / 100 });
  }
  if (productCents > 0) lines.push({ kind: "product", title: productTitle, amount: productCents / 100 });
  for (const c of costs) lines.push({ kind: "cost", title: c.title.trim() || "تكلفة خارجية", amount: cents(c.amount) / 100 });
  if (discountCents < 0) lines.push({ kind: "discount", title: "خصم", amount: discountCents / 100 });

  // أي فرق متبقٍّ بالهللات (حين لا توجد بنود عمل) يُضاف إلى أول سطر.
  const drift = finalCents - lines.reduce((s, l) => s + cents(l.amount), 0);
  if (drift !== 0 && lines.length) lines[0].amount = (cents(lines[0].amount) + drift) / 100;
  return lines;
}
