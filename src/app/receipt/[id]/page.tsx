import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getSettings } from "@/modules/core/queries";
import { ReceiptDocument } from "@/modules/documents/components/receipt-document";
import { getReceipt } from "@/modules/documents/queries";

export const metadata: Metadata = { title: "سند قبض" };
export const dynamic = "force-dynamic";

/** سند القبض للطباعة أو الحفظ PDF — للمستخدمين المسجّلين فقط. */
export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [receipt, settings] = await Promise.all([getReceipt(id), getSettings()]);
  if (!receipt) notFound();

  return (
    <div className="force-light min-h-dvh bg-bg text-ink print:min-h-0 print:bg-transparent">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10 print:max-w-none print:p-0">
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Link href={`/revenue?month=${receipt.date.slice(0, 7)}`} className="btn btn-secondary">
              العودة للإيرادات
            </Link>
            {receipt.invoice && (
              <Link href={`/invoice/${receipt.invoice.id}`} className="btn btn-secondary">
                الفاتورة {receipt.invoice.number}
              </Link>
            )}
          </div>
          <PrintButton />
        </div>
        <ReceiptDocument receipt={receipt} company={settings} />
      </div>
    </div>
  );
}
