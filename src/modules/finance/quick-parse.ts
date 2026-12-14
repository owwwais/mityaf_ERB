// الإدخال السريع للمصروف: جملة عربية قصيرة تتحول إلى حقول النموذج، بلا ذكاء اصطناعي ولا اتصال.
// مثال: «120 دولار فيقما أمس» أو «عبدالله دفع 85 ضيافة اجتماع عميل كاش».
// النتيجة اقتراح يملأ النموذج ويراجعه المستخدم قبل الحفظ.

import { addDays } from "../../lib/format";
import { toLatinDigits } from "../../lib/validation";
import type { Currency, Method } from "./constants";

type Option = { value: string; label: string };

export type QuickContext = {
  today: string;
  categories: Option[];
  partners: Option[];
  projects: Option[];
  myPartnerId: string | null;
};

export type QuickParse = {
  amount: number | null;
  currency: Currency;
  date: string | null;
  description: string;
  categoryId: string | null;
  /** undefined = لم يُذكر. null = خزينة الشركة. */
  paidBy: string | null | undefined;
  projectId: string | null;
  method: Method | null;
};

/** يوحّد الكتابة للمقارنة: بلا تشكيل ولا تطويل، والهمزات والتاء المربوطة والألف المقصورة موحّدة. */
export function normalizeArabic(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي");
}

const CURRENCY_WORDS: [Currency, string[]][] = [
  ["USD", ["$", "دولار", "دولارات", "usd", "dollar", "dollars"]],
  ["EUR", ["€", "يورو", "eur", "euro"]],
  ["GBP", ["£", "جنيه", "استرليني", "gbp"]],
  ["AED", ["درهم", "دراهم", "aed"]],
  ["SAR", ["ريال", "ريالات", "ر.س", "رس", "sar", "sr"]],
];

const METHOD_WORDS: [Method, string[]][] = [
  ["card", ["بطاقه", "بالبطاقه", "فيزا", "مدي", "ماستركارد", "ابل", "visa", "mada", "card"]],
  ["cash", ["كاش", "نقدا", "نقد", "نقدي", "cash"]],
  ["transfer", ["تحويل", "حواله", "بتحويل"]],
];

/** كلمات تدل على الفئة، مفتاحها جزء من اسم الفئة الافتراضية. */
const CATEGORY_HINTS: [string, string[]][] = [
  ["استضاف", ["سيرفر", "سيرفرات", "خادم", "خوادم", "هوستنق", "استضافه", "hosting", "server", "aws", "vercel", "supabase", "neon", "hetzner", "digitalocean"]],
  ["نطاق", ["دومين", "نطاق", "domain", "godaddy", "namecheap"]],
  ["اشتراك", ["اشتراك", "فيقما", "فيجما", "نوشن", "figma", "notion", "github", "adobe", "slack", "canva", "كانفا", "zoom", "google", "workspace", "microsoft"]],
  ["ذكاء", ["claude", "كلود", "openai", "chatgpt", "gpt", "anthropic", "gemini", "midjourney", "cursor"]],
  ["تسويق", ["اعلان", "اعلانات", "حمله", "سناب", "تويتر", "انستقرام", "تيك", "ads", "مؤثر", "تسويق"]],
  ["مستقل", ["مستقل", "فريلانسر", "مصمم", "مطور", "خمسات", "مستقل", "freelancer", "upwork", "fiverr"]],
  ["حكوم", ["حكوميه", "سجل", "زكاه", "ضريبه", "بلدي", "بلديه", "الغرفه", "توثيق", "قوي", "مقيم", "تامينات"]],
  ["بنك", ["بنكيه", "بنك", "بوابه", "stripe", "moyasar", "مويسر", "tap", "هايبر", "hyperpay", "عموله"]],
  ["اجهز", ["جهاز", "لابتوب", "شاشه", "ماوس", "كيبورد", "ايفون", "ماك", "سماعه", "macbook"]],
  ["اتصال", ["انترنت", "جوال", "شريحه", "stc", "موبايلي", "زين", "فايبر", "باقه"]],
  ["تدريب", ["دوره", "كورس", "تدريب", "udemy", "كتاب", "ورشه", "coursera"]],
  ["مواصل", ["اوبر", "كريم", "تاكسي", "بنزين", "وقود", "قهوه", "غداء", "عشاء", "ضيافه", "مطعم", "فطور", "مواقف", "uber", "careem", "طيران", "فندق"]],
];

const TREASURY_PHRASES = ["الخزينه", "الشركه", "حساب الشركه"];
const SELF_WORDS = ["مني", "حسابي", "جيبي", "بطاقتي"];
const VERB_FILLERS = new Set(["دفعت", "دفعنا", "دفع", "دفعها", "دفعه", "اشتريت", "اشترينا", "اشتري", "شراء", "سداد", "سددت", "تم", "صرفت", "صرف"]);
const EDGE_FILLERS = new Set(["من", "على", "علي", "في", "ل", "لـ", "ب", "بـ", "حق", "قيمه", "مقابل", "و", "الي", "الى", "عن"]);

type Token = { raw: string; norm: string; used: boolean };

const stripPunct = (s: string) => s.replace(/^[«»"'(),،.:؛!?]+|[«»"'(),،:؛!?]+$/g, "");

function parseDayMonth(token: string, today: string): string | null {
  const t = toLatinDigits(token);
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/);
  if (!m) return null;
  const day = +m[1];
  const month = +m[2];
  const thisYear = +today.slice(0, 4);
  let year = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : thisYear;
  let out = iso(year, month, day);
  // تاريخ بلا سنة في المستقبل يعني السنة الماضية.
  if (out && !m[3] && out > today) {
    year -= 1;
    out = iso(year, month, day);
  }
  return out;
}

function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return date.toISOString().slice(0, 10);
}

/** كلمات الاسم المهمة (3 أحرف فأكثر)، بلا «ال» التعريف. */
function keyWords(label: string): string[] {
  return normalizeArabic(label)
    .split(/[\s\-—–·(),/]+/)
    .map((w) => w.replace(/^ال(?=.{3,})/, ""))
    .filter((w) => w.length >= 3);
}

const tokenHas = (token: Token, word: string) => token.norm === word || token.norm.replace(/^(ال|بال|وال|لل|ل|ب|و)(?=.{3,})/, "") === word || token.norm.includes(word);

export function parseQuickExpense(text: string, ctx: QuickContext): QuickParse {
  const tokens: Token[] = text
    .split(/\s+/)
    .map(stripPunct)
    .filter(Boolean)
    .map((raw) => ({ raw, norm: normalizeArabic(raw), used: false }));

  const result: QuickParse = { amount: null, currency: "SAR", date: null, description: "", categoryId: null, paidBy: undefined, projectId: null, method: null };
  let currencySeen = false;

  // ── التاريخ النسبي والصريح ──
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.used) continue;
    if (t.norm === "اول" && tokens[i + 1]?.norm === "امس") {
      result.date = addDays(ctx.today, -2);
      t.used = tokens[i + 1].used = true;
    } else if (t.norm === "امس" || t.norm === "البارحه") {
      result.date = addDays(ctx.today, -1);
      t.used = true;
    } else if (t.norm === "اليوم") {
      result.date = ctx.today;
      t.used = true;
    } else if (t.norm === "قبل" && tokens[i + 1] && /^\d+$/.test(toLatinDigits(tokens[i + 1].raw)) && /^(يوم|ايام|يومين)$/.test(tokens[i + 2]?.norm ?? "")) {
      result.date = addDays(ctx.today, -Number(toLatinDigits(tokens[i + 1].raw)));
      t.used = tokens[i + 1].used = tokens[i + 2].used = true;
    } else if (t.norm === "قبل" && tokens[i + 1]?.norm === "يومين") {
      result.date = addDays(ctx.today, -2);
      t.used = tokens[i + 1].used = true;
    } else if (!result.date) {
      const d = parseDayMonth(t.raw, ctx.today);
      if (d && d <= ctx.today) {
        result.date = d;
        t.used = true;
      }
    }
  }

  // ── المبلغ والعملة ──
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.used) continue;
    for (const [code, words] of CURRENCY_WORDS) {
      if (words.includes(t.norm)) {
        result.currency = code;
        currencySeen = true;
        t.used = true;
      }
    }
    if (t.used || result.amount != null) continue;
    const m = toLatinDigits(t.raw).match(/^([$€£])?(\d+(?:\.\d+)?)([$€£]|ر\.?س|sar|usd)?$/i);
    if (!m) continue;
    result.amount = Number(m[2]);
    t.used = true;
    const symbol = (m[1] ?? m[3] ?? "").toLowerCase();
    if (symbol) {
      const code = CURRENCY_WORDS.find(([, words]) => words.includes(symbol) || words.includes(symbol.replace(".", "")))?.[0];
      if (code) {
        result.currency = code;
        currencySeen = true;
      }
    }
  }
  if (!currencySeen) result.currency = "SAR";

  // ── طريقة الدفع ──
  for (const t of tokens) {
    if (t.used) continue;
    const found = METHOD_WORDS.find(([, words]) => words.includes(t.norm));
    if (found && !result.method) {
      result.method = found[0];
      t.used = true;
      if (t.norm === "ابل") {
        const next = tokens[tokens.indexOf(t) + 1];
        if (next?.norm === "باي") next.used = true;
      }
    }
  }

  // ── من دفع ──
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.used) continue;
    const joined = normalizeArabic(tokens.slice(i, i + 2).map((x) => x.raw).join(" "));
    const treasury = TREASURY_PHRASES.find((p) => t.norm === p || joined === p || t.norm === `${p}`);
    if (treasury && (tokens[i - 1]?.norm === "من" || tokens[i + 1]?.norm.startsWith("دفع"))) {
      result.paidBy = null;
      t.used = true;
      if (joined === treasury && tokens[i + 1]) tokens[i + 1].used = true;
      if (tokens[i - 1]?.norm === "من") tokens[i - 1].used = true;
      if (tokens[i - 2]?.norm === "حساب" || tokens[i - 1]?.norm === "حساب") (tokens[i - 1].norm === "حساب" ? tokens[i - 1] : tokens[i - 2]).used = true;
      continue;
    }
    if (SELF_WORDS.includes(t.norm) || (t.norm === "من" && SELF_WORDS.includes(tokens[i + 1]?.norm ?? ""))) {
      if (ctx.myPartnerId) result.paidBy = ctx.myPartnerId;
      t.used = true;
      if (t.norm === "من") tokens[i + 1].used = true;
      continue;
    }
    const partner = ctx.partners.find((p) => {
      const first = keyWords(p.label)[0] ?? normalizeArabic(p.label);
      return first.length >= 3 && (t.norm === first || t.norm === `ل${first}` || t.norm === `${first}`);
    });
    if (partner) {
      result.paidBy = partner.value;
      t.used = true;
      if (tokens[i - 1]?.norm === "من") tokens[i - 1].used = true;
    }
  }

  // ── المشروع: الاسم كاملاً، أو كلمة «مشروع» مع كلمة من اسمه، أو كلمتان من اسمه ──
  const projectKeyIdx = tokens.findIndex((t) => /^(ل|على|لل)?مشروع$/.test(t.norm) || t.norm === "المشروع");
  let bestProject: { value: string; score: number; words: string[] } | null = null;
  for (const p of ctx.projects) {
    const words = keyWords(p.label);
    const hits = words.filter((w) => tokens.some((t) => !t.used && tokenHas(t, w)));
    const full = normalizeArabic(text).includes(normalizeArabic(p.label));
    const score = full ? 100 : hits.length;
    const enough = full || hits.length >= 2 || (projectKeyIdx >= 0 && hits.length >= 1);
    if (enough && (!bestProject || score > bestProject.score)) bestProject = { value: p.value, score, words: hits };
  }
  if (bestProject) {
    result.projectId = bestProject.value;
    if (projectKeyIdx >= 0) {
      tokens[projectKeyIdx].used = true;
      for (const t of tokens.slice(projectKeyIdx + 1)) {
        if (!t.used && bestProject.words.some((w) => tokenHas(t, w))) t.used = true;
        else break;
      }
    }
  }

  // ── الفئة: كلمات اسمها، ثم الكلمات الدالة ──
  let bestCategory: { value: string; score: number } | null = null;
  const free = tokens.filter((t) => !t.used);
  for (const c of ctx.categories) {
    const label = normalizeArabic(c.label);
    let score = keyWords(c.label).filter((w) => free.some((t) => tokenHas(t, w))).length * 2;
    for (const [fragment, words] of CATEGORY_HINTS) {
      if (label.includes(fragment)) score += words.filter((w) => free.some((t) => tokenHas(t, normalizeArabic(w)))).length;
    }
    if (score > 0 && (!bestCategory || score > bestCategory.score)) bestCategory = { value: c.value, score };
  }
  result.categoryId = bestCategory?.value ?? null;

  // ── الوصف: ما بقي، بلا أفعال الدفع ولا حروف الجر المعلّقة على الأطراف ──
  let rest = tokens.filter((t) => !t.used && !VERB_FILLERS.has(t.norm));
  while (rest.length && EDGE_FILLERS.has(rest[0].norm)) rest = rest.slice(1);
  while (rest.length && EDGE_FILLERS.has(rest.at(-1)!.norm)) rest = rest.slice(0, -1);
  result.description = rest.map((t) => t.raw).join(" ");
  if (!result.description && bestCategory) result.description = ctx.categories.find((c) => c.value === bestCategory.value)!.label;
  return result;
}
