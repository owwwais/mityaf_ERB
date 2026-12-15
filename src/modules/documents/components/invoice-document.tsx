import { Fragment } from "react";
import { SpectrumBar } from "@/components/ui";
import { clock, date, hijri, moneyFixed, num, pct, riyadhDay } from "@/lib/format";
import { tafqit } from "@/lib/tafqit";
import type { Invoice } from "../schema";
import { invoiceTitle } from "../invoice";
import { CompanyBlock } from "./receipt-document";
import { QrCode } from "./qr";

const amount = moneyFixed;

export type InvoiceDocumentData = {
  invoice: Invoice;
  number: string;
  creditNote: { number: string; issuedAt: Date; reason: string } | null;
  original: { number: string; issuedAt: Date } | null;
};

/**
 * الفاتورة كما صدرت: كل ما فيها من اللقطة المحفوظة لحظة الإصدار، لا من الإعدادات الحالية.
 * الحقول وفق متطلبات الفاتورة الضريبية المبسطة والكاملة في المرحلة الأولى.
 */
export async function InvoiceDocument({ data }: { data: InvoiceDocumentData }) {
  const { invoice, number, creditNote, original } = data;
  const credit = invoice.kind === "credit_note";
  const title = invoiceTitle(invoice.kind, invoice.taxable, invoice.buyer.vatNumber);
  const englishTitle = credit ? "Credit Note" : !invoice.taxable ? "Invoice" : invoice.buyer.vatNumber ? "Tax Invoice" : "Simplified Tax Invoice";
  const vatPct = invoice.lines[0]?.vatPct ?? 0;
  const issuedDay = riyadhDay(invoice.issuedAt);

  return (
    <article className="card overflow-hidden print:rounded-none print:border-0 print:shadow-none">
      <SpectrumBar className="h-1.5" />
      <div className="p-6 sm:p-10 print:p-0 print:pt-4">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6">
          <CompanyBlock
            company={{ companyName: invoice.seller.name, vatNumber: invoice.seller.vatNumber, crNumber: invoice.seller.crNumber, companyAddress: invoice.seller.address }}
            showVat={invoice.taxable}
          />
          <div className="text-sm leading-relaxed">
            <p className="text-xl font-bold text-ink-strong">{title}</p>
            <p dir="ltr" className="text-end text-[12px] tracking-wide text-ink-3 uppercase">
              {englishTitle}
            </p>
            <p className="mt-1 text-ink-2">
              الرقم: <span dir="ltr" className="font-mono text-[13px]">{number}</span>
            </p>
            <p className="text-ink-2">
              تاريخ الإصدار: {date(issuedDay)}، {clock(invoice.issuedAt)}
            </p>
            <p className="text-ink-3">{hijri(issuedDay)}</p>
            {invoice.supplyDate !== issuedDay && <p className="text-ink-2">تاريخ التوريد: {date(invoice.supplyDate)}</p>}
          </div>
        </header>

        {credit && original && (
          <div className="mt-5 rounded-md border border-line-strong bg-surface-2 px-4 py-3 text-sm">
            إشعار دائن يلغي الفاتورة <span dir="ltr" className="font-mono">{original.number}</span> الصادرة في {date(riyadhDay(original.issuedAt))}.
            {invoice.reason && <span className="mt-1 block text-ink-2">السبب: {invoice.reason}</span>}
          </div>
        )}
        {!credit && creditNote && (
          <div className="mt-5 rounded-md border border-danger/40 bg-danger-soft px-4 py-3 text-sm text-danger">
            أُلغيت هذه الفاتورة بالإشعار الدائن <span dir="ltr" className="font-mono">{creditNote.number}</span> في {date(riyadhDay(creditNote.issuedAt))}
            {creditNote.reason ? `: ${creditNote.reason}` : "."}
          </div>
        )}

        <section className="mt-6 grid gap-1 text-sm">
          <p className="eyebrow">المشتري</p>
          <p className="text-base font-semibold">{invoice.buyer.name}</p>
          {invoice.buyer.vatNumber && (
            <p className="text-ink-2">
              الرقم الضريبي: <span dir="ltr" className="font-mono">{invoice.buyer.vatNumber}</span>
            </p>
          )}
          {invoice.buyer.address && <p className="text-ink-2">{invoice.buyer.address}</p>}
        </section>

        <section className="relative mt-6 overflow-x-auto rounded-sm border border-line">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-surface-2 text-[12.5px] text-ink-2">
              <tr className="border-b border-line">
                <th className="py-2 ps-3 text-start font-semibold">الوصف</th>
                <th className="px-2 py-2 text-center font-semibold">الكمية</th>
                <th className="px-2 py-2 text-end font-semibold max-sm:hidden">سعر الوحدة</th>
                {invoice.taxable && <th className="px-2 py-2 text-end font-semibold max-sm:hidden">الضريبة</th>}
                <th className="py-2 pe-3 text-end font-semibold">{invoice.taxable ? "الإجمالي شامل الضريبة" : "الإجمالي"}</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line, i) => (
                <Fragment key={i}>
                  <tr className="border-b border-line last:border-b-0">
                    <td className="py-2.5 ps-3 align-top">{line.description}</td>
                    <td className="px-2 py-2.5 text-center align-top">{num(line.quantity)}</td>
                    <td className="px-2 py-2.5 text-end align-top whitespace-nowrap max-sm:hidden">{amount(line.unitPrice)}</td>
                    {invoice.taxable && (
                      <td className="px-2 py-2.5 text-end align-top whitespace-nowrap max-sm:hidden">
                        {amount(line.vat)} <span className="text-xs text-ink-3">({pct(line.vatPct)})</span>
                      </td>
                    )}
                    <td className="py-2.5 pe-3 text-end align-top font-semibold whitespace-nowrap">{amount(line.total)}</td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </section>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
          {invoice.taxable && invoice.qr ? (
            <div className="flex items-end gap-3">
              <QrCode value={invoice.qr} label="رمز الاستجابة السريعة للفاتورة" />
              <p className="max-w-40 text-[11.5px] leading-relaxed text-ink-3">امسح الرمز بتطبيق الهيئة للتحقق من البائع والإجمالي والضريبة.</p>
            </div>
          ) : (
            <div />
          )}
          <dl className="w-full text-sm sm:w-80">
            <div className="flex justify-between gap-4 py-1.5">
              <dt className="text-ink-2">{invoice.taxable ? "الإجمالي غير شامل الضريبة" : "المجموع"}</dt>
              <dd className="whitespace-nowrap">{amount(invoice.subtotal)}</dd>
            </div>
            {invoice.taxable && (
              <div className="flex justify-between gap-4 py-1.5">
                <dt className="text-ink-2">ضريبة القيمة المضافة ({pct(vatPct)})</dt>
                <dd className="whitespace-nowrap">{amount(invoice.vatTotal)}</dd>
              </div>
            )}
            <div className="mt-1 flex justify-between gap-4 border-t border-line-strong pt-2.5 text-base font-bold">
              <dt>{invoice.taxable ? "الإجمالي شامل الضريبة" : "الإجمالي"}</dt>
              <dd className="whitespace-nowrap">{amount(invoice.total)}</dd>
            </div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">فقط {tafqit(invoice.total)} لا غير</p>
          </dl>
        </div>

        {!invoice.taxable && (
          <p className="mt-8 text-[11.5px] text-ink-3">{invoice.seller.name} غير مسجّلة في ضريبة القيمة المضافة، فلا تشمل هذه الفاتورة ضريبة.</p>
        )}
      </div>
    </article>
  );
}
