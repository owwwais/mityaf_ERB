import { BrandLogo, SpectrumBar } from "@/components/ui";
import { date, hijri, moneyFixed } from "@/lib/format";
import { tafqit } from "@/lib/tafqit";
import { METHODS, type Method } from "../../finance/constants";
import { paymentDescription } from "../invoice";
import type { Receipt } from "../queries";

export type DocumentCompany = { companyName: string; vatNumber: string; crNumber: string; companyAddress: string };

/** رقم السند مصفوفاً: 00012 */
export const receiptNumber = (n: number) => String(n).padStart(5, "0");

export function CompanyBlock({ company, showVat }: { company: DocumentCompany; showVat: boolean }) {
  return (
    <div>
      <BrandLogo height={40} alwaysLight />
      <div className="mt-2 space-y-0.5 text-[12.5px] leading-relaxed text-ink-3">
        <p className="font-semibold text-ink-2">{company.companyName}</p>
        {showVat && company.vatNumber && (
          <p>
            الرقم الضريبي: <span dir="ltr" className="font-mono">{company.vatNumber}</span>
          </p>
        )}
        {company.crNumber && (
          <p>
            السجل التجاري: <span dir="ltr" className="font-mono">{company.crNumber}</span>
          </p>
        )}
        {company.companyAddress && <p>{company.companyAddress}</p>}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-dashed border-line py-3 sm:grid-cols-[9rem_1fr] sm:gap-4">
      <dt className="text-[13px] text-ink-3">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

/** سند القبض: إثبات استلام مبلغ، يُطبع ويُسلَّم للعميل. ليس فاتورة ضريبية. */
export function ReceiptDocument({ receipt, company }: { receipt: Receipt; company: DocumentCompany }) {
  return (
    <article className="card overflow-hidden print:rounded-none print:border-0 print:shadow-none">
      <SpectrumBar className="h-1.5" />
      <div className="p-6 sm:p-10 print:p-0 print:pt-4">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6">
          <CompanyBlock company={company} showVat />
          <div className="text-sm leading-relaxed">
            <p className="text-xl font-bold text-ink-strong">سند قبض</p>
            <p className="text-ink-2">
              رقم السند: <span dir="ltr" className="font-mono text-[13px]">{receiptNumber(receipt.receiptNo)}</span>
            </p>
            <p className="text-ink-2">
              التاريخ: {date(receipt.date)} <span className="text-ink-3">· {hijri(receipt.date)}</span>
            </p>
          </div>
        </header>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-line-strong bg-surface-2 px-5 py-4">
          <span className="text-sm text-ink-2">المبلغ</span>
          <span className="text-2xl font-bold text-ink-strong">{moneyFixed(receipt.amount)}</span>
        </div>

        <dl className="mt-4">
          <Field label="استلمنا من">{receipt.clientName ?? "—"}</Field>
          <Field label="مبلغاً وقدره">فقط {tafqit(receipt.amount)} لا غير</Field>
          <Field label="وذلك عن">{paymentDescription(receipt)}</Field>
          <Field label="طريقة الدفع">{METHODS[receipt.method as Method] ?? receipt.method}</Field>
          <Field label="المستلم">{receipt.receivedByName ? `${receipt.receivedByName} (نيابة عن ${company.companyName})` : `حساب ${company.companyName}`}</Field>
          {receipt.notes.trim() && <Field label="ملاحظات">{receipt.notes}</Field>}
          {receipt.invoice && (
            <Field label="الفاتورة">
              <span dir="ltr" className="font-mono text-[13px]">
                {receipt.invoice.number}
              </span>
            </Field>
          )}
        </dl>

        <div className="mt-12 grid grid-cols-2 gap-8 text-center text-[13px] text-ink-3">
          <div>
            <div className="mx-auto mb-2 h-12 max-w-48 border-b border-line-strong" />
            توقيع المستلم
          </div>
          <div>
            <div className="mx-auto mb-2 h-12 max-w-48 border-b border-line-strong" />
            الختم
          </div>
        </div>

        <p className="mt-10 text-[11.5px] text-ink-3">
          سند قبض لإثبات الاستلام فقط{company.vatNumber ? "، وليس فاتورة ضريبية" : ""}.{receipt.createdByName ? ` سجّله ${receipt.createdByName} في نظام ${company.companyName}.` : ""}
        </p>
      </div>
    </article>
  );
}
