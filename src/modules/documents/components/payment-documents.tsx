import Link from "next/link";
import { FileCheck2, FileText, ReceiptText } from "lucide-react";
import { Modal } from "@/components/modal";
import { Alert } from "@/components/ui";
import { date, money } from "@/lib/format";
import type { PaymentRow } from "../../finance/queries";
import type { ActiveInvoice } from "../guard";
import { lineFromGross, paymentDescription } from "../invoice";
import { PaymentInvoiceForm } from "./forms";
import { receiptNumber } from "./receipt-document";

export type BillingState = { taxable: boolean; vatPct: number; ready: boolean; missing: string[] };

/** مستندات الدفعة من صف الإيرادات: سند القبض دائماً، والفاتورة إن صدرت أو نموذج إصدارها. */
export function PaymentDocuments({ payment, invoice, billing }: { payment: PaymentRow; invoice?: ActiveInvoice; billing: BillingState }) {
  const line = lineFromGross("", payment.amount, billing.vatPct);
  const breakdown = billing.taxable
    ? `المستلم ${money(line.total)} = ${money(line.net)} قبل الضريبة + ضريبة ${money(line.vat)}`
    : `فاتورة بلا ضريبة بمبلغ ${money(line.total)}: الشركة غير مسجّلة في ضريبة القيمة المضافة.`;
  return (
    <Modal
      trigger={invoice ? <FileCheck2 size={15} /> : <FileText size={15} />}
      triggerClassName={invoice ? "btn btn-ghost btn-icon text-success" : "btn btn-ghost btn-icon text-ink-3"}
      triggerLabel={invoice ? `مستندات الدفعة (الفاتورة ${invoice.number})` : "مستندات الدفعة"}
      title="مستندات الدفعة"
      description={`${money(payment.amount)} · ${date(payment.date)}${payment.clientName ? ` · ${payment.clientName}` : ""}`}
    >
      <div className="grid gap-5">
        <div className="flex flex-wrap gap-2">
          <Link href={`/receipt/${payment.id}`} className="btn btn-secondary">
            <ReceiptText size={16} /> سند القبض {receiptNumber(payment.receiptNo)}
          </Link>
          {invoice && (
            <Link href={`/invoice/${invoice.id}`} className="btn btn-secondary">
              <FileCheck2 size={16} /> الفاتورة {invoice.number}
            </Link>
          )}
        </div>
        {!invoice &&
          (billing.ready ? (
            <div className="border-t border-line pt-4">
              <p className="mb-3 text-sm font-semibold">إصدار فاتورة لهذه الدفعة</p>
              <PaymentInvoiceForm
                paymentId={payment.id}
                description={paymentDescription(payment)}
                buyer={{ name: payment.clientName, vatNumber: payment.clientVat, address: payment.clientAddress }}
                taxable={billing.taxable}
                breakdown={breakdown}
              />
            </div>
          ) : (
            <Alert level="warning">
              لإصدار فاتورة ضريبية أكمل أولاً: {billing.missing.join("، ")}.{" "}
              <Link href="/settings#billing" className="font-semibold underline">
                بيانات الفوترة
              </Link>
            </Alert>
          ))}
      </div>
    </Modal>
  );
}
