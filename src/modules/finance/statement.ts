// استيراد كشف الحساب البنكي (CSV): قراءة الملف، التعرف على الأعمدة، ومطابقة الحركات بما سُجّل مسبقاً.
// منطق صافٍ بلا قاعدة بيانات، يعمل في المتصفح والخادم ومغطّى بالاختبارات.

import { toLatinDigits } from "../../lib/validation";
import { normalizeArabic } from "../../lib/arabic";

export type Direction = "out" | "in";
export type StatementTx = { line: number; date: string; description: string; amount: number; direction: Direction };
export type ColumnMap = {
  /** رقم صف العناوين، أو -1 إن لم يوجد. */
  headerRow: number;
  date: number;
  description: number;
  /** عمود مبلغ واحد بإشارة، أو عمودا مدين ودائن. */
  amount: number | null;
  debit: number | null;
  credit: number | null;
};

/** يقرأ CSV بفاصلة أو فاصلة منقوطة أو Tab، مع الحقول المقتبسة. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, "");
  const sample = clean.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  const delimiter = [",", ";", "\t"].map((d) => ({ d, n: sample.reduce((s, l) => s + l.split(d).length - 1, 0) })).sort((a, b) => b.n - a.n)[0].d;

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field.trim() === "") {
      quoted = true;
      field = "";
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(field.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  row.push(field.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

function isoDate(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 ? date.toISOString().slice(0, 10) : null;
}

/** تواريخ الكشوف السعودية: يوم/شهر/سنة غالباً، ويُقبل سنة-شهر-يوم و«15 Dec 2026». الوقت بعد التاريخ يُتجاهل. */
export function parseStatementDate(raw: string): string | null {
  // الأرقام العربية فقط: المسافات تفصل اليوم عن الشهر في «15 Dec 2026».
  const s = raw
    .trim()
    .split(/[\sT]+(?=\d{1,2}:)/)[0]
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\s+/g, " ");
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return isoDate(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    // يوم/شهر افتراضياً؛ شهر/يوم فقط حين يستحيل غيره.
    return b > 12 && a <= 12 ? isoDate(+m[3], a, b) : isoDate(+m[3], b, a);
  }
  m = s.match(/^(\d{1,2})[- ]([a-z]{3})[a-z]*[- ,]+(\d{2,4})$/i);
  if (m && MONTHS[m[2].toLowerCase()]) return isoDate(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  // «December 14, 2026» كما يصدّرها Notion.
  m = s.match(/^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})$/i);
  if (m && MONTHS[m[1].toLowerCase()]) return isoDate(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  return null;
}

/** «1,234.50» و«(120.00)» و«120.00-» و«120 DR» و«-١٢٠» → رقم بإشارة. الفارغ أو غير الرقمي → null. */
export function parseAmount(raw: string): number | null {
  let s = toLatinDigits(raw.trim()).toLowerCase();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (/dr$|مدين$/.test(s)) negative = true;
  s = s.replace(/sar|ر\.?س|cr|dr|مدين|دائن/g, "");
  if (s.endsWith("-")) {
    negative = true;
    s = s.slice(0, -1);
  }
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  }
  s = s.replace(/^\+/, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return negative ? -n : n;
}

const HEADER_WORDS = {
  date: ["تاريخ", "date"],
  description: ["وصف", "البيان", "بيان", "تفاصيل", "description", "details", "narrative", "particulars", "memo", "transaction", "العمليه", "remarks"],
  debit: ["مدين", "سحب", "مسحوب", "خصم", "debit", "withdrawal", "dr"],
  credit: ["دائن", "ايداع", "مودع", "credit", "deposit", "cr"],
  amount: ["مبلغ", "amount", "value", "القيمه"],
  balance: ["رصيد", "balance"],
};

function headerKind(cell: string): keyof typeof HEADER_WORDS | null {
  const c = normalizeArabic(cell).trim();
  if (!c) return null;
  // الرصيد أولاً: «الرصيد الدائن» رصيد لا حركة.
  for (const kind of ["balance", "date", "debit", "credit", "amount", "description"] as const) {
    if (HEADER_WORDS[kind].map(normalizeArabic).some((w) => (w.length <= 2 ? c.split(/[\s_/()-]+/).includes(w) : c.includes(w)))) return kind;
  }
  return null;
}

/** يبحث عن صف العناوين في أول الملف، وإلا يستنتج الأعمدة من محتواها. */
export function detectColumns(rows: string[][]): ColumnMap | null {
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const kinds = rows[r].map(headerKind);
    const find = (k: string) => kinds.indexOf(k as never);
    const date = find("date");
    const debit = find("debit");
    const credit = find("credit");
    const amount = find("amount");
    if (date < 0 || (amount < 0 && debit < 0 && credit < 0)) continue;
    let description = find("description");
    if (description < 0) {
      // أطول عمود نصي تحت العناوين
      const widths = rows[r].map((_, i) => rows.slice(r + 1, r + 30).reduce((s, row) => s + (parseAmount(row[i] ?? "") == null && !parseStatementDate(row[i] ?? "") ? (row[i]?.length ?? 0) : 0), 0));
      description = widths.indexOf(Math.max(...widths));
    }
    const split = debit >= 0 || credit >= 0;
    return { headerRow: r, date, description, amount: split ? null : amount, debit: split && debit >= 0 ? debit : null, credit: split && credit >= 0 ? credit : null };
  }
  // بلا عناوين: عمود التواريخ، وأول عمود أرقام بعده، وأطول نص.
  const body = rows.slice(0, 30);
  const width = Math.max(0, ...body.map((r) => r.length));
  const share = (test: (v: string) => boolean, i: number) => body.filter((r) => r[i] && test(r[i])).length / Math.max(body.length, 1);
  const cols = Array.from({ length: width }, (_, i) => i);
  const date = cols.find((i) => share((v) => !!parseStatementDate(v), i) > 0.6);
  const amount = cols.find((i) => i !== date && share((v) => parseAmount(v) != null, i) > 0.6);
  if (date == null || amount == null) return null;
  const description = cols.filter((i) => i !== date && i !== amount).sort((a, b) => body.reduce((s, r) => s + (r[b]?.length ?? 0), 0) - body.reduce((s, r) => s + (r[a]?.length ?? 0), 0))[0];
  return { headerRow: -1, date, description: description ?? amount, amount, debit: null, credit: null };
}

/** الصفوف إلى حركات. عمود المبلغ الواحد: السالب خارج إلا إن عُكست الإشارة. */
export function toTransactions(rows: string[][], map: ColumnMap, opts: { flipSign?: boolean } = {}): StatementTx[] {
  const out: StatementTx[] = [];
  rows.forEach((row, line) => {
    if (line <= map.headerRow) return;
    const date = parseStatementDate(row[map.date] ?? "");
    if (!date) return;
    const description = (row[map.description] ?? "").replace(/\s+/g, " ").trim();
    let signed: number | null = null;
    if (map.amount != null) {
      const v = parseAmount(row[map.amount] ?? "");
      signed = v == null ? null : opts.flipSign ? -v : v;
    } else {
      const debit = map.debit != null ? parseAmount(row[map.debit] ?? "") : null;
      const credit = map.credit != null ? parseAmount(row[map.credit] ?? "") : null;
      if (debit) signed = -Math.abs(debit);
      else if (credit) signed = Math.abs(credit);
    }
    if (!signed) return;
    out.push({ line, date, description, amount: Math.round(Math.abs(signed) * 100) / 100, direction: signed < 0 ? "out" : "in" });
  });
  return out;
}

export type Existing = { id: string; date: string; amount: number; direction: Direction; label: string };
export type Match = { id: string; label: string; date: string };

const dayDiff = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

/**
 * يطابق كل حركة بسجل قائم بالمبلغ نفسه والاتجاه نفسه خلال أيام قليلة (البنك يقيّد متأخراً أحياناً).
 * كل سجل يُطابَق مرة واحدة، والأقرب تاريخاً أولاً.
 */
export function matchTransactions(txs: StatementTx[], existing: Existing[], toleranceDays = 3): Map<number, Match> {
  const pairs: { line: number; idx: number; gap: number }[] = [];
  for (const tx of txs) {
    existing.forEach((e, idx) => {
      if (e.direction !== tx.direction || Math.abs(e.amount - tx.amount) > 0.009) return;
      const gap = dayDiff(e.date, tx.date);
      if (gap <= toleranceDays) pairs.push({ line: tx.line, idx, gap });
    });
  }
  pairs.sort((a, b) => a.gap - b.gap || a.line - b.line);
  const result = new Map<number, Match>();
  const taken = new Set<number>();
  for (const p of pairs) {
    if (result.has(p.line) || taken.has(p.idx)) continue;
    const e = existing[p.idx];
    result.set(p.line, { id: e.id, label: e.label, date: e.date });
    taken.add(p.idx);
  }
  return result;
}

/** يحذف رموز البطاقات والأرقام المرجعية من وصف البنك ليصبح وصفاً مقروءاً. */
export function cleanBankDescription(raw: string): string {
  const cleaned = raw
    .replace(/\b(pos|purchase|ecom|e-commerce|online|apple pay|mada|visa|mastercard|card)\b/gi, " ")
    .replace(/(شراء|عملية|نقاط بيع|مدى|بطاقة)\s*/g, " ")
    .replace(/[*#]+\d*/g, " ")
    .replace(/\b\d{4,}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || raw).slice(0, 200);
}

/** بطاقة أم تحويل، من كلمات الوصف. */
export function guessMethod(raw: string): "card" | "transfer" {
  return /\b(pos|purchase|ecom|apple pay|mada|visa|mastercard|card)\b|شراء|مدى|نقاط بيع|بطاقة/i.test(raw) ? "card" : "transfer";
}
