import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock } from "lucide-react";
import { PrintButton } from "@/components/print-button";
import { date, todayISO } from "@/lib/format";
import { ClientQuote } from "@/modules/pricing/components/client-quote";
import { AcceptPanel, ViewBeacon } from "@/modules/pricing/components/public-quote";
import { getPublicSettings, getQuoteByToken } from "@/modules/pricing/public";

export const metadata: Metadata = { title: "عرض سعر من مطياف", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** صفحة العرض العامة: يفتحها العميل من الرابط بلا حساب، ويقبل العرض منها. */
export default async function PublicQuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [row, settings] = await Promise.all([getQuoteByToken(token), getPublicSettings()]);
  if (!row) notFound();
  const { quote } = row;
  const expired = quote.status !== "accepted" && !!quote.validUntil && quote.validUntil < todayISO();

  let footer;
  if (quote.status === "accepted") {
    footer = (
      <section className="mt-10 flex gap-3 rounded-md border border-success/30 bg-success-soft p-5 break-inside-avoid">
        <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-success" aria-hidden />
        <div>
          <p className="font-bold">تمت الموافقة على العرض</p>
          <p className="mt-0.5 text-sm text-ink-2">
            {quote.acceptedByName ? `وافق عليه ${quote.acceptedByName}` : "تمت الموافقة"}
            {quote.acceptedAt ? ` بتاريخ ${date(quote.acceptedAt.toISOString())}` : ""}. شكراً لثقتك بـ{settings.companyName}.
          </p>
        </div>
      </section>
    );
  } else if (quote.status === "rejected" || expired) {
    footer = (
      <section className="mt-10 flex gap-3 rounded-md border border-line-strong bg-surface-2 p-5">
        <Clock size={22} className="mt-0.5 shrink-0 text-ink-3" aria-hidden />
        <div>
          <p className="font-bold">{expired ? "انتهت صلاحية هذا العرض" : "هذا العرض لم يعد متاحاً"}</p>
          <p className="mt-0.5 text-sm text-ink-2">تواصل معنا وسنرسل لك عرضاً محدَّثاً.</p>
        </div>
      </section>
    );
  } else {
    footer = <AcceptPanel token={token} companyName={settings.companyName} />;
  }

  return (
    <div className="force-light min-h-dvh bg-bg text-ink print:min-h-0 print:bg-transparent">
      <ViewBeacon token={token} />
      <div className="mx-auto max-w-3xl px-4 py-6 sm:py-10 print:max-w-none print:p-0">
        <div className="no-print mb-5 flex justify-end">
          <PrintButton />
        </div>
        <ClientQuote
          settings={settings}
          footer={footer}
          quote={{
            number: quote.number,
            title: quote.title,
            issuedAt: (quote.sentAt ?? quote.updatedAt).toISOString(),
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
