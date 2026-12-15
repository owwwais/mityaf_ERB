import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, Wallet } from "lucide-react";
import { BalanceBars } from "@/components/charts";
import { Alert, Badge, Card, EmptyState, PageHeader, Row, Stat, cx } from "@/components/ui";
import { date, dateShort, money, pct } from "@/lib/format";
import { FLOW_KINDS, type FlowItem } from "@/modules/finance/forecast";
import { cashForecast } from "@/modules/finance/queries";

export const metadata: Metadata = { title: "توقّع السيولة" };

const weekLabel = (i: number, start: string, end: string) => (i === 0 ? "هذا الأسبوع" : i === 1 ? "الأسبوع القادم" : `${dateShort(start)} – ${dateShort(end)}`);

function ItemLine({ item }: { item: FlowItem }) {
  const meta = FLOW_KINDS[item.kind];
  const label = item.href ? (
    <Link href={item.href} className="hover:underline">
      {item.label}
    </Link>
  ) : (
    item.label
  );
  return (
    <li className="flex items-baseline gap-3 py-1.5 text-[13px]">
      <span className="num w-14 shrink-0 text-ink-3">{dateShort(item.date)}</span>
      <span className="min-w-0 flex-1">
        <span className={cx(!meta.certain && "text-ink-2")}>{label}</span>
        {!meta.certain && (
          <span className="ms-2">
            <Badge tone={item.kind === "overdue" ? "warning" : "info"}>{item.kind === "overdue" ? "متأخر" : "مرجّح"}</Badge>
          </span>
        )}
      </span>
      <span className={cx("num shrink-0 font-medium", item.amount < 0 ? "text-danger" : !meta.certain ? "text-ink-2" : "text-success")}>
        {money(item.amount, { digits: 0, sign: true })}
      </span>
    </li>
  );
}

export default async function CashPage() {
  const d = await cashForecast();
  const f = d.forecast;
  const negative = f.firstNegative != null ? f.weeks[f.firstNegative] : null;
  const negativeEvenWithUpside = f.weeks.find((w) => w.balanceWithUpside < 0);
  const hasFlows = f.weeks.some((w) => w.items.length > 0) || f.overdue.length > 0;

  return (
    <>
      <PageHeader
        title="توقّع السيولة"
        description="ما سيدخل ويخرج في الأسابيع الثلاثة عشر القادمة، من جدول الدفعات والاشتراكات والتكاليف المتكررة. المؤكد منفصل عن المحتمل."
      />

      {negative && (
        <Alert level="danger" title={`الرصيد المؤكد ينزل تحت الصفر ${negative.index === 0 ? "هذا الأسبوع" : negative.index === 1 ? "الأسبوع القادم" : `في أسبوع ${dateShort(negative.start)}`}: ${money(negative.balance, { digits: 0 })}`}>
          {negativeEvenWithUpside
            ? "حتى لو حُصّلت المتأخرات وقُبلت العروض بنسبتكم المعتادة. أجّلوا مصروفاً أو قدّموا موعد دفعة قبل ذلك الأسبوع."
            : "يتغطى إن حُصّلت المتأخرات أو قُبلت العروض المرسلة. تابعوا التحصيل قبل ذلك الأسبوع."}
        </Alert>
      )}

      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="النقد اليوم"
          value={money(f.startingCash, { digits: 0 })}
          tone={f.startingCash < 0 ? "danger" : undefined}
          hint={`كل ما دخل ناقص كل ما خرج، أينما كان. رصيد الخزينة الدفتري ${money(d.position.treasury, { digits: 0 })}، والباقي حصص الشريكين غير الموزّعة.`}
        />
        <Stat
          label={`بعد 13 أسبوعاً (${dateShort(f.end)})`}
          value={money(f.endBalance, { digits: 0 })}
          tone={f.endBalance < 0 ? "danger" : f.endBalance > f.startingCash ? "success" : undefined}
          hint={`الصافي المؤكد ${money(f.endBalance - f.startingCash, { digits: 0, sign: true })}`}
        />
        <Stat
          label="أدنى رصيد مؤكد"
          value={money(f.lowest.balance, { digits: 0 })}
          tone={f.lowest.balance < 0 ? "danger" : undefined}
          hint={f.lowest.balance < f.startingCash ? weekLabel(f.lowest.weekIndex, f.weeks[f.lowest.weekIndex].start, f.weeks[f.lowest.weekIndex].end) : "لا ينخفض عن اليوم"}
        />
        <Stat
          label="مع المتأخرات والعروض"
          value={money(f.endBalanceWithUpside, { digits: 0 })}
          hint={`متأخرات ${money(f.totals.overdue, { digits: 0 })} · عروض مرجّحة ${money(f.totals.opportunity, { digits: 0 })}`}
        />
      </div>

      {!hasFlows ? (
        <Card>
          <EmptyState
            icon={<Wallet size={20} />}
            title="لا حركة متوقعة بعد"
            description="يُبنى التوقع من أقساط المشاريع ومواعيدها، والاشتراكات، والتكاليف المتكررة. أضفها ليظهر رصيدكم أسبوعاً بأسبوع."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/projects" className="btn btn-secondary btn-sm">المشاريع</Link>
                <Link href="/expenses/recurring" className="btn btn-secondary btn-sm">التكاليف المتكررة</Link>
              </div>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5">
            <Card title="الرصيد المتوقع آخر كل أسبوع">
              <BalanceBars
                seriesA="المؤكد"
                seriesB="مع المتأخرات والعروض"
                data={f.weeks.map((w) => ({
                  key: w.start,
                  label: dateShort(w.start),
                  a: w.balance,
                  b: w.balanceWithUpside,
                  detail: `داخل ${money(w.inflow, { digits: 0 })} · خارج ${money(w.outflow, { digits: 0 })}${w.upside ? ` · محتمل ${money(w.upside, { digits: 0 })}` : ""}`,
                }))}
              />
            </Card>

            <Card title="أسبوعاً بأسبوع" description="افتح الأسبوع لترى حركاته." flush>
              <div className="hidden grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))_1.25rem] gap-3 border-b border-line px-5 py-2 text-xs text-ink-3 sm:grid">
                <span>الأسبوع</span>
                <span className="text-end">داخل</span>
                <span className="text-end">خارج</span>
                <span className="text-end">الرصيد المؤكد</span>
                <span className="text-end">مع المحتمل</span>
                <span />
              </div>
              <ul className="divide-y divide-line">
                {f.weeks.map((w) => (
                  <li key={w.start}>
                    <details className="group">
                      <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_1.25rem] items-baseline gap-x-3 gap-y-0.5 px-5 py-3 hover:bg-surface-2 sm:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))_1.25rem] [&::-webkit-details-marker]:hidden">
                        <span className="text-sm font-medium">{weekLabel(w.index, w.start, w.end)}</span>
                        <span className="num hidden text-end text-sm text-success sm:block">{w.inflow ? money(w.inflow, { digits: 0, sign: true }) : "—"}</span>
                        <span className="num hidden text-end text-sm text-danger sm:block">{w.outflow ? money(-w.outflow, { digits: 0 }) : "—"}</span>
                        <span className={cx("num text-end text-sm font-semibold", w.balance < 0 && "text-danger")}>{money(w.balance, { digits: 0 })}</span>
                        <span className={cx("num hidden text-end text-sm text-ink-2 sm:block", w.balanceWithUpside < 0 && "text-danger")}>{money(w.balanceWithUpside, { digits: 0 })}</span>
                        <ChevronDown size={16} className="self-center text-ink-3 transition-transform group-open:rotate-180" aria-hidden />
                        <span className="num col-span-2 text-xs text-ink-3 sm:hidden">
                          داخل {money(w.inflow, { digits: 0 })} · خارج {money(w.outflow, { digits: 0 })}
                          {w.upside ? ` · محتمل ${money(w.upside, { digits: 0 })}` : ""}
                        </span>
                      </summary>
                      <div className="bg-surface-2/60 px-5 pb-3 pt-1">
                        {w.items.length ? (
                          <ul className="divide-y divide-line">
                            {w.items.map((item, i) => (
                              <ItemLine key={`${item.kind}-${item.label}-${i}`} item={item} />
                            ))}
                          </ul>
                        ) : (
                          <p className="py-2 text-[13px] text-ink-3">لا حركة مجدولة في هذا الأسبوع.</p>
                        )}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="min-w-0 space-y-5">
            <Card title="على ماذا بُني التوقع">
              <Row label="أقساط لها موعد" value={money(f.totals.installment, { digits: 0, sign: true })} />
              <Row label={`اشتراكات (${d.subscriptionsCount})`} value={money(f.totals.subscription, { digits: 0, sign: true })} />
              <Row label={`تكاليف متكررة (${d.costsCount})`} value={money(-f.totals.cost, { digits: 0 })} />
              <Row label={`مصروف متغير: متوسط ${d.variable.windowDays} يوماً`} value={money(-f.totals.variable, { digits: 0 })} />
              <p className="mt-3 text-xs leading-relaxed text-ink-3">
                البند المتكرر يتكرر في يوم آخر تسجيل له، وما فات موعده ولم يُسجَّل يُحتسب هذا الأسبوع. الفصلي والسنوي الذي لم يُسجَّل قط يُوزَّع مخصصاً شهرياً
                لأن موعده مجهول. المصروف المتغير هو ما لا يرتبط ببند متكرر: {money(d.variable.weekly, { digits: 0 })} أسبوعياً.
              </p>
            </Card>

            <Card title="محتمل لا مؤكد">
              <Row label={`متأخرات لم تُحصَّل (${f.overdue.length})`} value={money(f.totals.overdue, { digits: 0 })} />
              <Row label={`عروض مرسلة (${d.pendingQuotes})`} value={money(f.totals.opportunity, { digits: 0 })} />
              <p className="mt-3 text-xs leading-relaxed text-ink-3">
                العرض يُحتسب بدفعته المقدمة فقط مضروبة في احتمال القبول {pct(d.odds.probability * 100)}،{" "}
                {d.odds.fromHistory ? `وهو معدل تحويلكم الفعلي في ${d.odds.closed} عرضاً حُسم` : "وهو هدف الخطة إلى أن يُحسم 5 عروض فيُستبدل بمعدلكم الفعلي"}، في
                تاريخ انتهاء صلاحيته.
              </p>
              {f.overdue.length > 0 && (
                <ul className="mt-3 divide-y divide-line border-t border-line">
                  {f.overdue.map((item, i) => (
                    <ItemLine key={`overdue-${i}`} item={item} />
                  ))}
                </ul>
              )}
            </Card>

            {(f.undated.count > 0 || d.unscheduled.count > 0) && (
              <Card title="لا يدخل التوقع">
                {f.undated.count > 0 && (
                  <Row label={`أقساط «عند التسليم» بلا موعد تسليم (${f.undated.count})`} value={money(f.undated.total, { digits: 0 })} />
                )}
                {d.unscheduled.count > 0 && <Row label={`مشاريع بلا جدول دفعات (${d.unscheduled.count})`} value={money(d.unscheduled.total, { digits: 0 })} />}
                <p className="mt-3 text-xs leading-relaxed text-ink-3">حدّدوا موعد التسليم أو جدول الدفعات في صفحة المشروع ليدخل المبلغ في أسبوعه.</p>
              </Card>
            )}
            <p className="px-1 text-xs text-ink-3">محسوب حتى {date(f.end)}.</p>
          </div>
        </div>
      )}
    </>
  );
}
