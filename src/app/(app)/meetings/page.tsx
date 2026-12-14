import type { Metadata } from "next";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, Circle } from "lucide-react";
import { ActionButton, ActionForm, SelectField, TextAreaField, TextField } from "@/components/form";
import { Alert, Card, EmptyState, PageHeader, cx } from "@/components/ui";
import { addDays, date, dateShort, hours, money, num, todayISO, weekStart as weekStartOf } from "@/lib/format";
import { getSettings, listPartners, partnerOptions } from "@/modules/core/queries";
import { WEEKLY_TARGETS } from "@/modules/dashboard/queries";
import { monthTotals } from "@/modules/finance/queries";
import { saveReview, togglePriority } from "@/modules/meetings/actions";
import { getReview, listReviews, weekMetrics } from "@/modules/meetings/queries";
import { scheduleOverview } from "@/modules/projects/queries";
import { approvalInbox, currentPartnerLoads } from "@/modules/governance/queries";
import { cashForecast } from "@/modules/finance/queries";
import { planOverview } from "@/modules/plan/queries";

export const metadata: Metadata = { title: "الاجتماع الأسبوعي" };

const lines = (text: string) =>
  text
    .split(/\n+/)
    .map((l) => l.replace(/^[-•*\s]+/, "").trim())
    .filter(Boolean);

function Metric({ label, value, previous, target, hint }: { label: string; value: string; previous?: string; target?: { ok: boolean; text: string }; hint?: string }) {
  return (
    <div className="rounded-sm border border-line bg-tile/60 p-3.5">
      <p className="text-[12.5px] text-ink-3">{label}</p>
      <p className="mt-0.5 text-lg font-bold">{value}</p>
      {target && (
        <p className={cx("text-xs font-medium", target.ok ? "text-success" : "text-ink-3")}>
          {target.ok ? "✓ " : ""}
          {target.text}
        </p>
      )}
      {previous != null && <p className="text-xs text-ink-3">الأسبوع الماضي {previous}</p>}
      {hint && <p className="text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const sp = await searchParams;
  const today = todayISO();
  const current = weekStartOf(today);
  const requested = /^\d{4}-\d{2}-\d{2}$/.test(sp.week ?? "") ? weekStartOf(sp.week!) : current;
  const week = requested > current ? current : requested;
  const prevWeek = addDays(week, -7);
  const isCurrent = week === current;

  const [settings, partners, metrics, previous, review, previousReview, history, schedules, month, approvals, loads, cash, plan] = await Promise.all([
    getSettings(),
    listPartners(),
    weekMetrics(week),
    weekMetrics(prevWeek),
    getReview(week),
    getReview(prevWeek),
    listReviews(),
    scheduleOverview(),
    monthTotals(week.slice(0, 7)),
    approvalInbox(),
    currentPartnerLoads(),
    cashForecast(),
    planOverview(),
  ]);
  const negativeWeek = cash.forecast.firstNegative != null ? cash.forecast.weeks[cash.forecast.firstNegative] : null;
  // بنود للنقاش: اعتراضات الشهر، وطلبات معلّقة، وشريك فوق طاقته.
  const discuss = [
    ...approvals.recent.filter((a) => a.status === "rejected").map((a) => ({ key: a.id, href: a.href, text: `اعتراض على ${a.summary}${a.decisionNote ? `: ${a.decisionNote}` : ""}` })),
    ...[...approvals.forMe, ...approvals.mine].map((a) => ({ key: a.id, href: a.href, text: `بانتظار الموافقة: ${a.summary}` })),
    ...loads.filter((l) => l.state === "over").map((l) => ({ key: l.partnerId, href: "/partners#load", text: `${l.name} فوق طاقته: ${num(l.avg)} س أسبوعياً من ${num(l.declared)} معلنة` })),
    ...(negativeWeek
      ? [{ key: "cash", href: "/cash", text: `الرصيد المتوقع ينزل تحت الصفر أسبوع ${dateShort(negativeWeek.start)}: ${money(negativeWeek.balance, { digits: 0 })}` }]
      : []),
    // فرضية حسمتها البيانات ولم يُكتب قرارها بعد: مكانها هذا الاجتماع.
    ...plan.hypotheses
      .filter((h) => (h.status === "met" || h.status === "not_met") && !h.decision?.decision)
      .map((h) => ({ key: `h-${h.key}`, href: `/plan#h-${h.key}`, text: `فرضية ${h.status === "met" ? "ثبتت" : "لم تثبت"} وتحتاج قراراً: ${h.title}` })),
  ];

  const owners = partnerOptions(partners);
  const overdue = schedules.reduce((s, r) => s + r.schedule.overdue, 0);
  const decisionLog = history.filter((r) => r.weekStart !== week && lines(r.decisions).length > 0);
  const priorities = [0, 1, 2].map((i) => review?.priorities[i] ?? null);
  const fmtMoney = (n: number) => money(n, { digits: 0 });
  const range = `${dateShort(week)} – ${date(addDays(week, 6))}`;

  return (
    <>
      <PageHeader
        title="الاجتماع الأسبوعي"
        description="45 دقيقة: الأرقام، ما تم، العوائق، قرارات الأسبوع، وأهم ثلاث أولويات. اجتماع ثابت لا يُلغى."
        actions={
          <div className="flex items-center gap-1">
            <Link href={`/meetings?week=${prevWeek}`} className="btn btn-secondary btn-icon" aria-label="الأسبوع السابق">
              <ChevronRight size={17} />
            </Link>
            <span className="min-w-44 text-center text-sm font-semibold">{range}</span>
            <Link
              href={`/meetings?week=${addDays(week, 7)}`}
              className={cx("btn btn-secondary btn-icon", isCurrent && "pointer-events-none opacity-40")}
              aria-label="الأسبوع التالي"
              aria-disabled={isCurrent}
            >
              <ChevronLeft size={17} />
            </Link>
            {!isCurrent && (
              <Link href="/meetings" className="btn btn-ghost btn-sm">
                هذا الأسبوع
              </Link>
            )}
          </div>
        }
      />

      <Card className="mb-5" title="١. الأرقام" description="تُحسب من المسجّل في النظام، فلا تُحضَّر قبل الاجتماع">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="الإيراد المستلم" value={fmtMoney(metrics.revenue)} previous={fmtMoney(previous.revenue)} />
          <Metric label="المصروف" value={fmtMoney(metrics.expenses)} previous={fmtMoney(previous.expenses)} />
          <Metric
            label="مقابلات العملاء"
            value={num(metrics.interviews, 0)}
            target={{ ok: metrics.interviews >= WEEKLY_TARGETS.interviews, text: `الهدف ${WEEKLY_TARGETS.interviews}` }}
            previous={num(previous.interviews, 0)}
          />
          <Metric
            label="عملاء محتملون جدد"
            value={num(metrics.newLeads, 0)}
            target={{ ok: metrics.newLeads >= WEEKLY_TARGETS.newLeads, text: `الهدف ${WEEKLY_TARGETS.newLeads}` }}
            previous={num(previous.newLeads, 0)}
          />
          <Metric
            label="عروض مُرسلة"
            value={num(metrics.quotesSent, 0)}
            target={{ ok: metrics.quotesSent >= WEEKLY_TARGETS.quotesSent, text: `الهدف ${WEEKLY_TARGETS.quotesSent}` }}
            previous={num(previous.quotesSent, 0)}
          />
          {partners.map((p) => {
            const logged = metrics.hoursByPartner.get(p.id) ?? 0;
            return (
              <Metric
                key={p.id}
                label={`ساعات ${p.name}`}
                value={hours(logged)}
                target={{ ok: logged >= p.weeklyHours * 0.5 && logged <= p.weeklyHours * 1.1, text: `من ${hours(p.weeklyHours)} معلنة` }}
                previous={hours(previous.hoursByPartner.get(p.id) ?? 0)}
              />
            );
          })}
          <Metric
            label="إيراد الشهر حتى الآن"
            value={fmtMoney(month.revenue)}
            hint={settings.monthlyRevenueTarget > 0 ? `من هدف ${fmtMoney(settings.monthlyRevenueTarget)}` : undefined}
          />
          <Metric label="أقساط متأخرة الآن" value={fmtMoney(overdue)} hint={overdue > 0 ? "تابعوها قبل أي عمل جديد" : "لا شيء متأخر"} />
        </div>
        {settings.monthlyExpenseCap > 0 && month.overhead > settings.monthlyExpenseCap && (
          <div className="mt-4">
            <Alert level="warning">المصروف التشغيلي هذا الشهر تجاوز السقف المتفق عليه ({fmtMoney(settings.monthlyExpenseCap)}).</Alert>
          </div>
        )}
        {discuss.length > 0 && (
          <div className="mt-4">
            <Alert level="info" title="للنقاش">
              <ul className="mt-1 list-disc space-y-1 ps-5">
                {discuss.map((d) => (
                  <li key={d.key}>
                    <Link href={d.href} className="underline-offset-2 hover:underline">
                      {d.text}
                    </Link>
                  </li>
                ))}
              </ul>
            </Alert>
          </div>
        )}
      </Card>

      <Card className="mb-5" title="٢. أولويات الأسبوع الماضي" description="هل أُنجزت؟ اضغط لتعليمها">
        {!previousReview || previousReview.priorities.length === 0 ? (
          <p className="text-sm text-ink-3">لم تُسجَّل أولويات للأسبوع الماضي.</p>
        ) : (
          <ul className="space-y-2">
            {previousReview.priorities.map((p, i) => (
              <li key={i} className="flex items-center gap-3">
                <ActionButton
                  action={togglePriority.bind(null, previousReview.id, i)}
                  className={cx("btn btn-icon size-8 border", p.done ? "border-success bg-success-soft text-success" : "border-line-strong text-ink-3")}
                  label={p.done ? "تعليم كغير منجزة" : "تعليم كمنجزة"}
                >
                  {p.done ? <Check size={16} /> : <Circle size={14} />}
                </ActionButton>
                <span className={cx("text-sm", p.done && "text-ink-3 line-through")}>{p.text}</span>
                {p.ownerId && <span className="text-xs text-ink-3">· {partners.find((x) => x.id === p.ownerId)?.name}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="mb-5" title="٣. محضر هذا الأسبوع" description={review ? `آخر تحديث ${date(review.updatedAt.toISOString())}` : "لم يُكتب بعد"}>
        {/* key: نموذج جديد لكل أسبوع، وإلا بقيت قيم الأسبوع السابق في الحقول عند التنقل */}
        <ActionForm key={week} action={saveReview} keepValues submitLabel="حفظ المحضر" className="grid gap-4 lg:grid-cols-2">
          <input type="hidden" name="weekStart" value={week} />
          <TextAreaField label="ما تم" name="done" defaultValue={review?.done} rows={4} placeholder="ما أُنجز هذا الأسبوع، سطراً لكل أمر" />
          <TextAreaField label="العوائق" name="blockers" defaultValue={review?.blockers} rows={4} placeholder="ما الذي أبطأنا أو يحتاج قراراً؟" />
          <TextAreaField
            label="القرارات"
            name="decisions"
            defaultValue={review?.decisions}
            rows={4}
            className="lg:col-span-2"
            hint="سطر لكل قرار. تُجمع في سجل القرارات أسفل الصفحة."
          />
          <fieldset className="lg:col-span-2">
            <legend className="label">أهم 3 أولويات للأسبوع القادم</legend>
            <div className="space-y-2">
              {priorities.map((p, i) => (
                <div key={i} className="grid grid-cols-[1.25rem_minmax(0,1fr)_9rem] items-center gap-2">
                  <span className="text-sm font-semibold text-ink-3">{num(i + 1, 0)}</span>
                  <input type="hidden" name={`p${i}_done`} value={p?.done ? "true" : "false"} />
                  <TextField label={`الأولوية ${i + 1}`} name={`p${i}_text`} defaultValue={p?.text} className="[&_label]:sr-only" />
                  <SelectField label={`مسؤول الأولوية ${i + 1}`} name={`p${i}_owner`} options={owners} placeholder="كلاهما" defaultValue={p?.ownerId ?? ""} className="[&_label]:sr-only" />
                </div>
              ))}
            </div>
          </fieldset>
          <TextAreaField label="ملاحظات" name="notes" defaultValue={review?.notes} rows={2} className="lg:col-span-2" />
        </ActionForm>
      </Card>

      <Card flush title="سجل القرارات" description="ما اتفقتما عليه في الأسابيع السابقة">
        {decisionLog.length === 0 ? (
          <EmptyState title="لا قرارات مسجّلة بعد" description="اكتبا القرارات في محضر كل أسبوع لتتجمع هنا مرجعاً لكما." />
        ) : (
          <ul className="divide-y divide-line">
            {decisionLog.map((r) => (
              <li key={r.id} className="px-5 py-3.5">
                <Link href={`/meetings?week=${r.weekStart}`} className="eyebrow hover:underline">
                  أسبوع {dateShort(r.weekStart)}
                </Link>
                <ul className="mt-1.5 list-disc space-y-1 ps-5 text-sm leading-relaxed">
                  {lines(r.decisions).map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
