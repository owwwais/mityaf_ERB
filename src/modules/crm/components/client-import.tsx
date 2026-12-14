"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { FileUp, LoaderCircle } from "lucide-react";
import { useResultFeedback } from "@/components/form";
import { Badge, cx } from "@/components/ui";
import { decodeText } from "@/lib/decode";
import { dateShort, money } from "@/lib/format";
import { parseCsv } from "../../finance/statement";
import { importClients } from "../actions";
import { STAGES } from "../constants";
import { CLIENT_COLUMNS, detectClientColumns, findExisting, matchOwner, toClients, type ClientColumnMap, type ClientField, type ExistingClient } from "../import";

const FIELD_LABELS: Record<ClientField, string> = {
  name: "العميل / الجهة",
  stage: "مرحلة البيع",
  contactName: "جهة الاتصال",
  source: "المصدر",
  interest: "المنتج المهتم به",
  expectedValue: "القيمة المتوقعة",
  followUpDate: "موعد المتابعة",
  owner: "المسؤول",
  lastContact: "آخر تواصل",
  need: "الاحتياج",
  email: "البريد",
  nextStep: "الخطوة التالية",
  phone: "الهاتف",
  sector: "القطاع",
  notes: "ملاحظات",
};

export function ClientImport({ existing, partners }: { existing: ExistingClient[]; partners: { id: string; name: string }[] }) {
  const router = useRouter();
  const report = useResultFeedback();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<ClientColumnMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [update, setUpdate] = useState(false);
  const [pending, start] = useTransition();

  const items = useMemo(() => (map ? toClients(rows, map) : []), [rows, map]);
  const preview = useMemo(
    () =>
      items.map((c) => ({
        ...c,
        match: findExisting(c, existing),
        ownerName: partners.find((p) => p.id === matchOwner(c.owner, partners))?.name ?? null,
      })),
    [items, existing, partners],
  );
  const fresh = preview.filter((p) => !p.match).length;
  const dupes = preview.length - fresh;
  const actionable = update ? preview.length : fresh;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > 3 * 1024 * 1024) return setError("الملف أكبر من 3 ميجابايت.");
    const parsed = parseCsv(decodeText(await file.arrayBuffer()));
    const detected = detectClientColumns(parsed[0] ?? []);
    setFileName(file.name);
    setRows(parsed);
    setMap(detected);
    if (!detected) setError(`لم أجد عمود اسم العميل. في Notion اسمه «${CLIENT_COLUMNS.name[0]}»؛ أو سمِّ العمود «الاسم».`);
    if (fileRef.current) fileRef.current.value = "";
  }

  function submit() {
    start(async () => {
      const res = await importClients(items, { updateExisting: update });
      report(res);
      if (res.ok) router.push("/clients?view=board");
    });
  }

  const found = map ? (Object.keys(FIELD_LABELS) as ClientField[]).filter((f) => map[f] !== undefined) : [];
  const missing = map ? (Object.keys(FIELD_LABELS) as ClientField[]).filter((f) => map[f] === undefined) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-sm border border-dashed border-line-strong bg-tile/60 p-4">
        <span className="flex size-11 items-center justify-center rounded-sm bg-surface-2 text-ink-3">
          <FileUp size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{fileName ?? "ارفع ملف CSV من قاعدة «العملاء المحتملون (CRM)»"}</p>
          <p className="text-xs leading-relaxed text-ink-3">
            في Notion: افتح القاعدة ← ⋯ أعلى اليسار ← Export ← Markdown & CSV، ثم فك الضغط وارفع ملف CSV. يُقرأ في متصفحك، ولا يُحفظ إلا بعد ضغط «استيراد».
          </p>
        </div>
        <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" className="sr-only" id="clients-file" onChange={(e) => onFile(e.target.files?.[0])} />
        <label htmlFor="clients-file" className="btn btn-secondary cursor-pointer">
          {fileName ? "ملف آخر" : "اختيار الملف"}
        </label>
      </div>

      {error && (
        <p role="alert" className="rounded-sm border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}

      {map && (
        <div className="rounded-sm border border-line bg-surface px-4 py-3 text-[13px] leading-relaxed">
          <p>
            <span className="font-semibold text-ink">تعرّفت على:</span> <span className="text-ink-2">{found.map((f) => FIELD_LABELS[f]).join("، ")}</span>
          </p>
          {missing.length > 0 && (
            <p className="mt-1 text-ink-3">
              لم أجد: {missing.map((f) => FIELD_LABELS[f]).join("، ")}. {missing.includes("sector") && missing.length === 1 ? "(القطاع ليس في قاعدة Notion، أضفه لاحقاً.)" : ""}
            </p>
          )}
        </div>
      )}

      {preview.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <span>
              <strong>{preview.length}</strong> عميل في الملف
            </span>
            <span className="text-success">
              <strong>{fresh}</strong> جديد
            </span>
            {dupes > 0 && (
              <span className="text-ink-2">
                <strong>{dupes}</strong> موجود مسبقاً (بالاسم أو البريد أو الجوال)
              </span>
            )}
            {dupes > 0 && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-ink-2">
                <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={update} onChange={(e) => setUpdate(e.target.checked)} />
                حدّث الموجود بما في الملف
              </label>
            )}
          </div>
          <div className="table-wrap card">
            <table className="table">
              <thead>
                <tr>
                  <th className="cell-num">السطر</th>
                  <th>العميل</th>
                  <th>المرحلة</th>
                  <th className="max-md:hidden">المسؤول</th>
                  <th className="cell-num max-sm:hidden">القيمة</th>
                  <th className="max-md:hidden">المتابعة</th>
                  <th>في النظام</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((c) => (
                  <tr key={c.line} className={cx(c.match && !update && "opacity-55")}>
                    <td className="cell-num text-ink-3">{c.line}</td>
                    <td>
                      <span className="font-medium">{c.name}</span>
                      {(c.contactName || c.phone) && <span className="block text-xs text-ink-3">{[c.contactName, c.phone].filter(Boolean).join(" · ")}</span>}
                    </td>
                    <td>
                      <Badge tone={STAGES[c.stage].tone}>{STAGES[c.stage].label}</Badge>
                    </td>
                    <td className="text-ink-2 max-md:hidden">{c.ownerName ?? (c.owner ? <span className="text-ink-3">{c.owner} (غير مطابق)</span> : "—")}</td>
                    <td className="cell-num max-sm:hidden">{c.expectedValue > 0 ? money(c.expectedValue, { digits: 0 }) : "—"}</td>
                    <td className="whitespace-nowrap text-ink-2 max-md:hidden">{c.followUpDate ? dateShort(c.followUpDate) : "—"}</td>
                    <td className="text-xs whitespace-nowrap">{c.match ? <span className="text-ink-3">موجود: {c.match.name}</span> : <span className="font-semibold text-success">جديد</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-primary" disabled={pending || actionable === 0} onClick={submit}>
              {pending && <LoaderCircle size={16} className="animate-spin" aria-hidden />}
              {update && dupes > 0 ? `استيراد ${fresh} وتحديث ${dupes}` : `استيراد ${fresh} عميل`}
            </button>
            <p className="text-xs text-ink-3">«آخر تواصل» يصبح ملاحظة في الخط الزمني للعميل، و«المسؤول» يُطابق باسم الشريك.</p>
          </div>
        </>
      )}
    </div>
  );
}
