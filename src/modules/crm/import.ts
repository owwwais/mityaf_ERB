// استيراد العملاء من ملف CSV (تصدير قاعدة «العملاء المحتملون (CRM)» في Notion، أو أي جدول مشابه).
// منطق صافٍ يعمل في المتصفح للمعاينة وفي الخادم للحفظ، ومغطّى بالاختبارات.

import { normalizeArabic } from "../../lib/arabic";
import { toLatinDigits } from "../../lib/validation";
import { parseStatementDate } from "../finance/statement";
import { SOURCES, STAGES, type Source, type Stage } from "./constants";

export type ClientField =
  | "name"
  | "stage"
  | "contactName"
  | "source"
  | "interest"
  | "expectedValue"
  | "followUpDate"
  | "owner"
  | "lastContact"
  | "need"
  | "email"
  | "nextStep"
  | "phone"
  | "sector"
  | "notes";

/** أسماء الأعمدة المقبولة لكل حقل. الأولى هي أسماء قاعدة Notion كما هي. */
export const CLIENT_COLUMNS: Record<ClientField, string[]> = {
  name: ["العميل / الجهة", "العميل", "الجهة", "المنشأة", "اسم العميل", "الاسم", "name", "client", "company"],
  stage: ["مرحلة البيع", "المرحلة", "الحالة", "stage", "status"],
  contactName: ["اسم جهة الاتصال", "جهة الاتصال", "الشخص", "contact", "contact name"],
  source: ["المصدر", "source"],
  interest: ["المنتج المهتم به", "مهتم ب", "الاهتمام", "الخدمة", "interest", "product"],
  expectedValue: ["القيمة المتوقعة", "القيمة", "value", "expected value", "deal value"],
  followUpDate: ["موعد المتابعة", "تاريخ المتابعة", "follow up", "follow-up date"],
  owner: ["المسؤول", "owner", "assignee"],
  lastContact: ["آخر تواصل", "last contact"],
  need: ["الاحتياج / المشكلة", "الاحتياج", "المشكلة", "need", "problem"],
  email: ["البريد", "البريد الإلكتروني", "email", "e-mail"],
  nextStep: ["الخطوة التالية", "next step"],
  phone: ["الهاتف", "الجوال", "رقم الجوال", "phone", "mobile"],
  sector: ["القطاع", "المجال", "sector", "industry"],
  notes: ["ملاحظات", "notes"],
};

const key = (s: string) => normalizeArabic(s.replace(/^﻿/, "")).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export type ClientColumnMap = Partial<Record<ClientField, number>>;

/** يتعرف على الأعمدة من صف العناوين. بلا عمود اسم لا يمكن الاستيراد. */
export function detectClientColumns(header: string[]): ClientColumnMap | null {
  const keys = header.map(key);
  const map: ClientColumnMap = {};
  for (const [field, aliases] of Object.entries(CLIENT_COLUMNS) as [ClientField, string[]][]) {
    const wanted = aliases.map(key);
    const i = keys.findIndex((k, idx) => wanted.includes(k) && !Object.values(map).includes(idx));
    if (i >= 0) map[field] = i;
  }
  return map.name === undefined ? null : map;
}

const STAGE_BY_LABEL = new Map<string, Stage>(
  (Object.entries(STAGES) as [Stage, (typeof STAGES)[Stage]][]).flatMap(([k, v]) => [
    [key(v.label), k],
    [key(k), k],
  ]),
);
const SOURCE_BY_LABEL = new Map<string, Source>(
  (Object.entries(SOURCES) as [Source, string][]).flatMap(([k, v]) => [
    [key(v), k],
    [key(k), k],
  ]),
);

export function stageFrom(label: string): Stage {
  return STAGE_BY_LABEL.get(key(label)) ?? "new";
}
export function sourceFrom(label: string): Source {
  return SOURCE_BY_LABEL.get(key(label)) ?? (label.trim() ? "other" : "direct");
}

/** «﷼9,000.00» و«SAR 9,000» و«٩٠٠٠ ريال» → 9000. */
export function parseValue(raw: string): number {
  const s = toLatinDigits(raw).replace(/[^\d.]/g, "");
  const n = Number(s);
  return s && Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

export type ImportedClient = {
  line: number;
  name: string;
  stage: Stage;
  contactName: string;
  source: Source;
  interest: string;
  expectedValue: number;
  followUpDate: string | null;
  owner: string;
  lastContact: string | null;
  need: string;
  email: string;
  nextStep: string;
  phone: string;
  sector: string;
  notes: string;
};

const LIMITS: Partial<Record<ClientField, number>> = { name: 160, contactName: 120, phone: 40, email: 160, sector: 120, interest: 200, need: 1000, nextStep: 300, notes: 2000, owner: 120 };

/** الصفوف ← عملاء. الصف الأول عناوين، والصفوف بلا اسم تُتجاهل. */
export function toClients(rows: string[][], map: ClientColumnMap): ImportedClient[] {
  const out: ImportedClient[] = [];
  rows.forEach((row, i) => {
    if (i === 0) return;
    const get = (f: ClientField) => {
      const idx = map[f];
      const v = idx === undefined ? "" : (row[idx] ?? "").trim();
      return LIMITS[f] ? v.slice(0, LIMITS[f]) : v;
    };
    const name = get("name");
    if (!name) return;
    out.push({
      line: i + 1,
      name,
      stage: stageFrom(get("stage")),
      contactName: get("contactName"),
      source: sourceFrom(get("source")),
      interest: get("interest"),
      expectedValue: parseValue(get("expectedValue")),
      followUpDate: parseStatementDate(get("followUpDate")),
      // Notion يصدّر الأشخاص بأسمائهم مفصولة بفواصل؛ نأخذ الأول.
      owner: get("owner").split(",")[0].trim(),
      lastContact: parseStatementDate(get("lastContact")),
      need: get("need"),
      email: get("email").toLowerCase(),
      nextStep: get("nextStep"),
      phone: get("phone"),
      sector: get("sector"),
      notes: get("notes"),
    });
  });
  return out;
}

/** آخر 9 أرقام من الجوال: «+966 50 123 4567» و«0501234567» رقم واحد. */
export function phoneKey(phone: string): string {
  const digits = toLatinDigits(phone).replace(/\D/g, "");
  return digits.length >= 7 ? digits.slice(-9) : "";
}

export type ExistingClient = { id: string; name: string; email: string; phone: string };

/** عميل موجود بنفس الاسم أو البريد أو الجوال، أو null. */
export function findExisting(c: Pick<ImportedClient, "name" | "email" | "phone">, existing: ExistingClient[]): ExistingClient | null {
  const name = key(c.name);
  const email = c.email.trim().toLowerCase();
  const phone = phoneKey(c.phone);
  return (
    existing.find(
      (e) => key(e.name) === name || (email !== "" && e.email.trim().toLowerCase() === email) || (phone !== "" && phoneKey(e.phone) === phone),
    ) ?? null
  );
}

/** الشريك المطابق لاسم «المسؤول»: تطابق كامل، ثم الاسم الأول. */
export function matchOwner(owner: string, partners: { id: string; name: string }[]): string | null {
  const k = key(owner);
  if (!k) return null;
  const exact = partners.find((p) => key(p.name) === k);
  if (exact) return exact.id;
  const first = k.split(" ")[0];
  return partners.find((p) => key(p.name).split(" ")[0] === first)?.id ?? null;
}
