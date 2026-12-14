import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getSettings } from "@/modules/core/queries";
import { ClientQuote } from "@/modules/pricing/components/client-quote";
import { getQuote } from "@/modules/pricing/queries";

export const metadata: Metadata = { title: "عرض سعر" };
export const dynamic = "force-dynamic";

/** نسخة العميل للطباعة أو الحفظ PDF — للمستخدمين المسجّلين فقط. */
export default async function QuotePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [row, settings] = await Promise.all([getQuote(id), getSettings()]);
  if (!row) notFound();
  const { quote } = row;

  return (
    <div className="force-light min-h-dvh bg-bg text-ink print:min-h-0 print:bg-transparent">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10 print:max-w-none print:p-0">
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link href={`/pricing/${quote.id}`} className="btn btn-secondary">
            العودة للحاسبة
          </Link>
          <PrintButton />
        </div>
        <ClientQuote
          settings={settings}
          quote={{
            number: quote.number,
            title: quote.title,
            issuedAt: quote.updatedAt.toISOString(),
            validUntil: quote.validUntil,
            scopeIncluded: quote.scopeIncluded,
            scopeExcluded: quote.scopeExcluded,
            inputs: quote.inputs,
            result: quote.result,
            price: quote.price,
            clientName: row.clientName,
            clientContact: row.clientContact,
            productTitle: row.serviceKind === "product" ? row.serviceName : null,
          }}
        />
      </div>
    </div>
  );
}
