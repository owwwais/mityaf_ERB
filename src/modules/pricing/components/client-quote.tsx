import type { ReactNode } from "react";
import { BrandLogo, SpectrumBar } from "@/components/ui";
import { date, hijri, money, num, pct, weeks } from "@/lib/format";
import { clientBreakdown, type QuoteInput, type QuoteResult } from "../engine";

export type ClientQuoteData = {
  number: string;
  title: string;
  issuedAt: string;
  validUntil: string | null;
  scopeIncluded: string;
  scopeExcluded: string;
  inputs: QuoteInput;
  result: QuoteResult;
  price: number;
  clientName: string | null;
  clientContact: string | null;
  productTitle: string | null;
};

export type ClientQuoteSettings = { companyName: string; vatEnabled: boolean; vatPct: number; quoteTerms: string };

const bullets = (text: string) =>
  text
    .split(/\n+/)
    .map((l) => l.replace(/^[-•*\s]+/, "").trim())
    .filter(Boolean);

const amount = (n: number) => money(n, { digits: Number.isInteger(n) ? 0 : 2 });

/**
 * الوثيقة التي يراها العميل: النطاق، كل بند بسعره ومعيار قبوله، والتكاليف الخارجية بالتكلفة.
 * لا تكاليف داخلية ولا هوامش. تُستخدم في نسخة الطباعة وفي رابط العرض العام.
 */
export function ClientQuote({ quote, settings, footer }: { quote: ClientQuoteData; settings: ClientQuoteSettings; footer?: ReactNode }) {
  const { inputs, result } = quote;
  const monthly = inputs.billing === "monthly";
  const showPrices = inputs.showItemPrices !== false;
  const lines = clientBreakdown(inputs, result, quote.productTitle ?? "الأساس الجاهز المبني مسبقاً");
  const workLines = lines.filter((l) => l.kind === "item");
  const included = bullets(quote.scopeIncluded);
  const excluded = bullets(quote.scopeExcluded);
  const vat = settings.vatEnabled ? (quote.price * settings.vatPct) / 100 : 0;
  const downPayment = ((quote.price + vat) * inputs.downPaymentPct) / 100;
  let itemNo = 0;

  return (
    <article className="card overflow-hidden print:rounded-none print:border-0 print:shadow-none">
      <SpectrumBar className="h-1.5" />
      <div className="p-6 sm:p-10 print:p-0 print:pt-4">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6">
          <div>
            <BrandLogo height={44} alwaysLight />
            <p className="mt-2 text-[13px] text-ink-3">تقنية وأعمال ومنتجات للمنشآت الصغيرة والمتوسطة</p>
          </div>
          <div className="text-sm leading-relaxed">
            <p className="text-lg font-bold text-ink-strong">عرض سعر</p>
            <p className="text-ink-2">
              رقم العرض: <span dir="ltr" className="font-mono text-[13px]">{quote.number}</span>
            </p>
            <p className="text-ink-2">
              التاريخ: {date(quote.issuedAt)} <span className="text-ink-3">· {hijri(quote.issuedAt)}</span>
            </p>
            {quote.validUntil && <p className="text-ink-2">صالح حتى: {date(quote.validUntil)}</p>}
          </div>
        </header>

        <section className="mt-6">
          {quote.clientName && (
            <p className="text-sm text-ink-2">
              مقدَّم إلى: <strong className="text-ink">{quote.clientName}</strong>
              {quote.clientContact && <span> — عناية {quote.clientContact}</span>}
            </p>
          )}
          <h1 className="mt-2 text-2xl font-bold">{quote.title}</h1>
        </section>

        {lines.length > 0 && (
          <section className="mt-7">
            <h2 className="mb-2 text-[15px] font-bold">{showPrices ? "تفصيل السعر" : "مراحل العمل"}</h2>
            <div className="overflow-hidden rounded-sm border border-line">
              <table className="w-full border-collapse text-sm">
                <tbody>
                  {(showPrices ? lines : workLines).map((line, i) => {
                    if (line.kind === "item") itemNo += 1;
                    return (
                      <tr key={i} className="border-b border-line last:border-b-0">
                        <td className="w-9 py-2.5 ps-4 align-top font-semibold text-ink-3">{line.kind === "item" ? num(itemNo, 0) : ""}</td>
                        <td className="py-2.5 pe-3 align-top">
                          <span className={line.kind === "discount" ? "text-ink-2" : ""}>{line.title}</span>
                          {line.kind === "item" && line.acceptance && (
                            <span className="mt-0.5 block text-[12.5px] leading-relaxed text-ink-3">معيار القبول: {line.acceptance}</span>
                          )}
                          {line.kind === "product" && <span className="mt-0.5 block text-[12.5px] text-ink-3">منصة مبنية ومختبرة نبدأ منها بدل البناء من الصفر</span>}
                          {line.kind === "cost" && <span className="mt-0.5 block text-[12.5px] text-ink-3">خدمة خارجية بالتكلفة، دون هامش</span>}
                        </td>
                        {showPrices && <td className="py-2.5 pe-4 text-end align-top font-semibold whitespace-nowrap">{amount(line.amount)}</td>}
                      </tr>
                    );
                  })}
                </tbody>
                {showPrices && (
                  <tfoot>
                    <tr className="border-t border-line-strong bg-surface-2">
                      <td />
                      <td className="py-2.5 font-bold">{monthly ? "المجموع الشهري" : "المجموع"}</td>
                      <td className="py-2.5 pe-4 text-end font-bold whitespace-nowrap">{amount(quote.price)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>
        )}

        {(included.length > 0 || excluded.length > 0) && (
          <section className="mt-7 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
            {included.length > 0 && (
              <div>
                <h2 className="mb-2 text-[15px] font-bold">يشمل العرض</h2>
                <ul className="list-disc space-y-1 ps-5 text-sm leading-relaxed text-ink-2">
                  {included.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </div>
            )}
            {excluded.length > 0 && (
              <div>
                <h2 className="mb-2 text-[15px] font-bold">لا يشمل العرض</h2>
                <ul className="list-disc space-y-1 ps-5 text-sm leading-relaxed text-ink-2">
                  {excluded.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        <section className="mt-7 break-inside-avoid rounded-md bg-surface-2 p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm text-ink-2">{monthly ? "قيمة الباقة الشهرية" : "قيمة العرض"}</p>
              <p className="text-3xl font-bold">
                {money(quote.price, { digits: 0 })}
                {monthly && <span className="text-base font-medium text-ink-2"> / شهرياً</span>}
              </p>
            </div>
            <dl className="space-y-1 text-sm">
              {settings.vatEnabled && (
                <>
                  <div className="flex justify-between gap-8">
                    <dt className="text-ink-2">ضريبة القيمة المضافة {pct(settings.vatPct)}</dt>
                    <dd>{money(vat)}</dd>
                  </div>
                  <div className="flex justify-between gap-8 font-bold">
                    <dt>الإجمالي شامل الضريبة</dt>
                    <dd>{money(quote.price + vat)}</dd>
                  </div>
                </>
              )}
              {inputs.downPaymentPct > 0 && inputs.downPaymentPct < 100 && (
                <div className="flex justify-between gap-8">
                  <dt className="text-ink-2">دفعة مقدمة عند التعاقد ({pct(inputs.downPaymentPct)})</dt>
                  <dd className="font-semibold">{money(downPayment)}</dd>
                </div>
              )}
              {!monthly && result.deliveryWeeks != null && (
                <div className="flex justify-between gap-8">
                  <dt className="text-ink-2">مدة التنفيذ التقديرية</dt>
                  <dd className="font-semibold">نحو {weeks(result.deliveryWeeks)}</dd>
                </div>
              )}
            </dl>
          </div>
        </section>

        {settings.quoteTerms && (
          <section className="mt-7 break-inside-avoid">
            <h2 className="mb-2 text-[15px] font-bold">الشروط</h2>
            <p className="text-sm leading-relaxed whitespace-pre-line text-ink-2">{settings.quoteTerms}</p>
          </section>
        )}

        {footer ?? (
          <footer className="mt-10 grid grid-cols-2 gap-8 border-t border-line pt-6 text-sm break-inside-avoid">
            <div>
              <p className="text-ink-3">عن {settings.companyName}</p>
              <p className="mt-8 border-t border-line-strong pt-1.5 text-ink-3">الاسم والتوقيع</p>
            </div>
            <div>
              <p className="text-ink-3">موافقة العميل</p>
              <p className="mt-8 border-t border-line-strong pt-1.5 text-ink-3">الاسم والتوقيع والتاريخ</p>
            </div>
          </footer>
        )}
      </div>
    </article>
  );
}
