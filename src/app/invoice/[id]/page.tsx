import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Undo2 } from "lucide-react";
import { Modal } from "@/components/modal";
import { PrintButton } from "@/components/print-button";
import { CreditNoteForm } from "@/modules/documents/components/forms";
import { InvoiceDocument } from "@/modules/documents/components/invoice-document";
import { getInvoice } from "@/modules/documents/queries";

export const metadata: Metadata = { title: "فاتورة" };
export const dynamic = "force-dynamic";

/** الفاتورة أو الإشعار الدائن للطباعة أو الحفظ PDF — للمستخدمين المسجّلين فقط. */
export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getInvoice(id);
  if (!data) notFound();
  const { invoice } = data;
  const cancellable = invoice.kind === "invoice" && !data.creditNote;

  return (
    <div className="force-light min-h-dvh bg-bg text-ink print:min-h-0 print:bg-transparent">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10 print:max-w-none print:p-0">
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Link href="/invoices" className="btn btn-secondary">
              كل الفواتير
            </Link>
            {invoice.paymentId && (
              <Link href={`/receipt/${invoice.paymentId}`} className="btn btn-secondary">
                سند القبض
              </Link>
            )}
            {data.original && (
              <Link href={`/invoice/${invoice.refInvoiceId}`} className="btn btn-secondary">
                الفاتورة الأصلية
              </Link>
            )}
            {data.creditNote && (
              <Link href={`/invoice/${data.creditNote.id}`} className="btn btn-secondary">
                الإشعار الدائن
              </Link>
            )}
            {cancellable && (
              <Modal
                trigger={
                  <>
                    <Undo2 size={16} /> إلغاء بإشعار دائن
                  </>
                }
                triggerClassName="btn btn-secondary"
                title={`إلغاء الفاتورة ${data.number}`}
                description="لا تُحذف الفاتورة ولا تُعدَّل بعد إصدارها؛ تُلغى بإشعار دائن."
              >
                <CreditNoteForm invoiceId={invoice.id} />
              </Modal>
            )}
          </div>
          <PrintButton />
        </div>
        <InvoiceDocument data={data} />
        {data.issuedBy && <p className="no-print mt-3 text-center text-xs text-ink-3">أصدرها {data.issuedBy}</p>}
      </div>
    </div>
  );
}
