"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CircleCheck, FileUp, LoaderCircle } from "lucide-react";
import { useResultFeedback, type Option } from "@/components/form";
import { Badge, cx } from "@/components/ui";
import { dateShort, money } from "@/lib/format";
import { importStatement, matchStatement } from "../actions";
import { parseQuickExpense } from "../quick-parse";
import { cleanBankDescription, detectColumns, guessMethod, parseCsv, toTransactions, type ColumnMap, type Match } from "../statement";

type Choice = { checked: boolean; categoryId: string; projectId: string };

/** ملفات البنوك السعودية تأتي UTF-8 أو Windows-1256 (عربي قديم). */
function decode(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1256").decode(buffer);
  }
}

const colLabel = (rows: string[][], map: ColumnMap | null, i: number) => {
  const header = map && map.headerRow >= 0 ? rows[map.headerRow]?.[i] : "";
  const sample = rows[(map?.headerRow ?? -1) + 1]?.[i] ?? "";
  return `${i + 1}. ${header || sample}`.slice(0, 40);
};

export function StatementImport({ categories, projects, today }: { categories: Option[]; projects: Option[]; today: string }) {
  const router = useRouter();
  const report = useResultFeedback();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<ColumnMap | null>(null);
  const [flip, setFlip] = useState(false);
  const [matches, setMatches] = useState<Map<number, Match> | null>(null);
  const [choices, setChoices] = useState<Record<number, Choice>>({});
  const [error, setError] = useState<string | null>(null);
  const [matching, startMatching] = useTransition();
  const [importing, startImport] = useTransition();
  const [refresh, setRefresh] = useState(0);

  const txs = useMemo(() => (map ? toTransactions(rows, map, { flipSign: flip }) : []), [rows, map, flip]);
  const width = Math.max(0, ...rows.slice(0, 30).map((r) => r.length));
  const ctx = useMemo(() => ({ today, categories, partners: [], projects, myPartnerId: null }), [today, categories, projects]);

  useEffect(() => {
    if (!txs.length) return;
    startMatching(async () => {
      const res = await matchStatement(txs);
      if (!res.ok) return setError(res.message);
      const found = new Map(res.matches.map((m) => [m.line, m]));
      setMatches(found);
      // الجديد الخارج مُختار افتراضياً بفئة مقترحة؛ الوارد يُترك للمراجعة (قد يكون تحويلاً بين الشريكين).
      setChoices(
        Object.fromEntries(
          txs.map((t) => [
            t.line,
            { checked: !found.has(t.line) && t.direction === "out", categoryId: parseQuickExpense(cleanBankDescription(t.description), ctx).categoryId ?? "", projectId: "" },
          ]),
        ),
      );
    });
  }, [txs, ctx, refresh]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setMatches(null);
    if (file.size > 3 * 1024 * 1024) return setError("الملف أكبر من 3 ميجابايت؛ صدّر فترة أقصر.");
    const parsed = parseCsv(decode(await file.arrayBuffer()));
    const detected = detectColumns(parsed);
    setFileName(file.name);
    setRows(parsed);
    setMap(detected);
    setFlip(false);
    if (!detected) setError("لم أتعرف على أعمدة الكشف تلقائياً. حدّد عمود التاريخ والوصف والمبلغ يدوياً.");
    if (fileRef.current) fileRef.current.value = "";
  }

  const selected = txs.filter((t) => choices[t.line]?.checked && !matches?.has(t.line));
  const matchedCount = matches ? txs.filter((t) => matches.has(t.line)).length : 0;
  const set = (line: number, patch: Partial<Choice>) => setChoices((c) => ({ ...c, [line]: { ...c[line], ...patch } }));

  function submit() {
    startImport(async () => {
      const res = await importStatement(
        selected.map((t) => ({
          line: t.line,
          date: t.date,
          amount: t.amount,
          direction: t.direction,
          description: cleanBankDescription(t.description),
          raw: t.description,
          categoryId: t.direction === "out" ? choices[t.line].categoryId : "",
          projectId: choices[t.line].projectId,
          method: guessMethod(t.description),
        })),
      );
      report(res);
      if (res.ok) {
        router.refresh();
        setRefresh((n) => n + 1);
      }
    });
  }

  const columnSelect = (key: keyof ColumnMap, label: string, optional = false) =>
    map && (
      <label className="text-xs text-ink-3">
        {label}
        <select
          className="input input-sm mt-1"
          value={map[key] ?? ""}
          onChange={(e) => setMap({ ...map, [key]: e.target.value === "" ? null : Number(e.target.value) })}
        >
          {optional && <option value="">—</option>}
          {Array.from({ length: width }, (_, i) => (
            <option key={i} value={i}>
              {colLabel(rows, map, i)}
            </option>
          ))}
        </select>
      </label>
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-sm border border-dashed border-line-strong bg-tile/60 p-4">
        <span className="flex size-11 items-center justify-center rounded-sm bg-surface-2 text-ink-3">
          <FileUp size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{fileName ?? "ارفع كشف الحساب بصيغة CSV"}</p>
          <p className="text-xs leading-relaxed text-ink-3">
            من تطبيق البنك أو موقعه: كشف الحساب ← تصدير ← CSV (أو احفظ ملف Excel بصيغة CSV). يُقرأ في متصفحك، ولا يُحفظ إلا ما تختار تسجيله.
          </p>
        </div>
        <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" className="sr-only" id="statement-file" onChange={(e) => onFile(e.target.files?.[0])} />
        <label htmlFor="statement-file" className="btn btn-secondary cursor-pointer">
          {fileName ? "ملف آخر" : "اختيار الملف"}
        </label>
      </div>

      {error && (
        <p role="alert" className="rounded-sm border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      {rows.length > 0 && (
        <details className="rounded-sm border border-line bg-surface px-4 py-3" open={!map}>
          <summary className="cursor-pointer text-sm font-semibold">أعمدة الكشف</summary>
          {!map ? (
            <button type="button" className="btn btn-secondary btn-sm mt-3" onClick={() => setMap({ headerRow: 0, date: 0, description: 1, amount: 2, debit: null, credit: null })}>
              تحديد يدوي
            </button>
          ) : (
            <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {columnSelect("date", "التاريخ")}
              {columnSelect("description", "الوصف")}
              {columnSelect("amount", "مبلغ بإشارة", true)}
              {columnSelect("debit", "مدين (خارج)", true)}
              {columnSelect("credit", "دائن (داخل)", true)}
              <label className="text-xs text-ink-3">
                صف العناوين
                <input
                  type="number"
                  min={0}
                  className="input input-sm mt-1"
                  value={map.headerRow + 1}
                  onChange={(e) => setMap({ ...map, headerRow: Math.max(-1, Number(e.target.value) - 1) })}
                />
              </label>
              {map.amount != null && (
                <label className="flex items-center gap-2 text-sm sm:col-span-3">
                  <input type="checkbox" checked={flip} onChange={(e) => setFlip(e.target.checked)} className="size-4 accent-[var(--accent)]" />
                  المصروفات في هذا الكشف موجبة (اعكس الإشارة)
                </label>
              )}
            </div>
          )}
        </details>
      )}

      {map && txs.length === 0 && rows.length > 0 && <p className="text-sm text-ink-3">لا حركات مقروءة بهذه الأعمدة. راجع اختيار التاريخ والمبلغ.</p>}

      {txs.length > 0 && (
        <div className="card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
            <p className="text-sm text-ink-2">
              {txs.length} حركة · {matching ? "يطابق…" : `${matchedCount} مسجّلة مسبقاً · ${txs.length - matchedCount} جديدة`}
            </p>
            <button type="button" className="btn btn-primary" disabled={!selected.length || importing || matching} onClick={submit}>
              {importing && <LoaderCircle size={16} className="animate-spin" aria-hidden />}
              تسجيل {selected.length} حركة
            </button>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th className="w-10">
                    <span className="sr-only">اختيار</span>
                  </th>
                  <th>التاريخ</th>
                  <th>الوصف</th>
                  <th className="text-left">المبلغ</th>
                  <th>الحالة والتصنيف</th>
                </tr>
              </thead>
              <tbody>
                {txs.map((t) => {
                  const match = matches?.get(t.line);
                  const choice = choices[t.line];
                  return (
                    <tr key={t.line} className={cx(match && "opacity-70")}>
                      <td>
                        {!match && choice && (
                          <input
                            type="checkbox"
                            aria-label={`اختيار ${t.description}`}
                            checked={choice.checked}
                            onChange={(e) => set(t.line, { checked: e.target.checked })}
                            className="size-4 accent-[var(--accent)]"
                          />
                        )}
                      </td>
                      <td className="whitespace-nowrap text-ink-2">{dateShort(t.date)}</td>
                      <td className="min-w-48">
                        <span className="font-medium">{cleanBankDescription(t.description)}</span>
                        {cleanBankDescription(t.description) !== t.description && <span className="block text-xs text-ink-3">{t.description}</span>}
                      </td>
                      <td className={cx("cell-num font-semibold", t.direction === "in" ? "text-success" : "text-ink")}>
                        {money(t.direction === "in" ? t.amount : -t.amount, { sign: true })}
                      </td>
                      <td className="min-w-52">
                        {match ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-ink-3">
                            <CircleCheck size={14} className="text-success" aria-hidden />
                            مسجّلة: {match.label}
                          </span>
                        ) : !choice ? null : t.direction === "out" ? (
                          <div className="flex gap-1.5">
                            <select
                              aria-label="الفئة"
                              className="input input-sm min-w-0 flex-1"
                              value={choice.categoryId}
                              onChange={(e) => set(t.line, { categoryId: e.target.value, checked: true })}
                            >
                              <option value="">بلا فئة</option>
                              {categories.map((c) => (
                                <option key={c.value} value={c.value}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label="المشروع"
                              className="input input-sm min-w-0 flex-1"
                              value={choice.projectId}
                              onChange={(e) => set(t.line, { projectId: e.target.value, checked: true })}
                            >
                              <option value="">عام</option>
                              {projects.map((p) => (
                                <option key={p.value} value={p.value}>
                                  {p.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <Badge tone="info">وارد</Badge>
                            <select
                              aria-label="المشروع"
                              className="input input-sm min-w-0 flex-1"
                              value={choice.projectId}
                              onChange={(e) => set(t.line, { projectId: e.target.value, checked: true })}
                            >
                              <option value="">إيراد عام</option>
                              {projects.map((p) => (
                                <option key={p.value} value={p.value}>
                                  {p.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-5 py-3 text-xs leading-relaxed text-ink-3">
            تُسجَّل الحركات الخارجة مصروفات من خزينة الشركة، والواردة إيرادات للخزينة. الحركة المسجّلة مسبقاً (المبلغ نفسه خلال ثلاثة أيام) لا تُكرَّر. ما دفعه شريك من
            حسابه الشخصي سجّله من نموذج المصروف ليُحتسب له في التسوية.
          </p>
        </div>
      )}
    </div>
  );
}
