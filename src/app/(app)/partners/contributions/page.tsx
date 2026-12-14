import type { Metadata } from "next";
import { Gem, Pencil, Plus } from "lucide-react";
import { Meter } from "@/components/charts";
import { DeleteButton } from "@/components/form";
import { Modal } from "@/components/modal";
import { Alert, Badge, Card, EmptyState, PageHeader, Row, Tabs } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { date, hours, money, pct, todayISO } from "@/lib/format";
import { partnerOptions } from "@/modules/core/queries";
import { deleteContribution } from "@/modules/finance/actions";
import { ContributionForm } from "@/modules/finance/components/forms";
import { CONTRIBUTION_KINDS, PARTNER_TABS, type ContributionKindKey } from "@/modules/finance/constants";
import { getContributionsSummary, listContributions } from "@/modules/finance/queries";

export const metadata: Metadata = { title: "مساهمات المؤسسين" };

// لونا السلسلتين المعتمدان للرسوم؛ الشريك الثالث فما بعد بلون محايد مع تسميته المباشرة.
const SHARE_COLORS = ["var(--series-1)", "var(--series-2)", "var(--text-3)"];

export default async function ContributionsPage() {
  const user = await requireUser();
  const [summary, entries] = await Promise.all([getContributionsSummary(), listContributions()]);
  const isAdmin = user.role === "admin";
  const today = todayISO();
  const options = partnerOptions(summary.partnerRows);
  const fmt = (n: number) => money(n, { digits: 0 });

  return (
    <>
      <PageHeader
        title="الشركاء والخزينة"
        description="من يحمل المال الآن ولمن يعود، وما أدخله كل مؤسس في الشركة."
        actions={
          isAdmin && (
            <Modal trigger={<><Plus size={17} /> مساهمة</>} title="تسجيل مساهمة" description="مال دُفع كرأس مال، أو أصل أُدخل للشركة.">
              <ContributionForm partners={options} today={today} />
            </Modal>
          )
        }
      />
      <Tabs items={PARTNER_TABS} current="/partners/contributions" />

      <div className="mb-5">
        <Alert level="info" title="مرجع للنقاش، لا قرار">
          اتفاق المؤسسين ينص على بناء النسب على ثلاثة عناصر مكتوبة: الأصول التي يدخل بها كل طرف، والوقت، والمال المدفوع. هذه الصفحة تجمعها بالأرقام من
          سجل الساعات وما تسجّلانه هنا. حسم النسب والاستحقاق التدريجي قراركما، ويُراجع مع مختص.
        </Alert>
      </div>

      {summary.total > 0 && (
        <Card className="mb-5" title="نسبة كل مؤسس من مجموع المساهمات" description={`المجموع ${fmt(summary.total)}`}>
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={summary.partners.map((p) => `${p.name} ${Math.round(p.sharePct)}٪`).join("، ")}>
            {summary.partners
              .filter((p) => p.total > 0)
              .map((p, i) => (
                <div key={p.id} style={{ width: `${p.sharePct}%`, background: SHARE_COLORS[Math.min(i, SHARE_COLORS.length - 1)] }} />
              ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {summary.partners.map((p, i) => (
              <li key={p.id} className="flex items-center gap-2">
                <span className="size-2.5 rounded-sm" style={{ background: SHARE_COLORS[Math.min(i, SHARE_COLORS.length - 1)] }} aria-hidden />
                <span>{p.name}</span>
                <strong>{pct(p.sharePct, 1)}</strong>
                <span className="text-ink-3">{fmt(p.total)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mb-5 grid gap-4 sm:grid-cols-2">
        {summary.partners.map((p) => {
          const c = summary.commitment.get(p.id);
          const pocket = summary.paidFromPocket.get(p.id) ?? 0;
          return (
            <div key={p.id} className="card p-5">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <p className="font-semibold">{p.name}</p>
                <p className="text-lg font-bold">{fmt(p.total)}</p>
              </div>
              <Row label={`الوقت (${hours(p.timeHours)} × ${fmt(p.hourlyCost)})`} value={fmt(p.timeValue)} />
              <Row label="مال مدفوع كرأس مال" value={fmt(p.cash)} />
              <Row label="أصول أدخلها" value={fmt(p.assets)} />
              {p.other > 0 && <Row label="أخرى" value={fmt(p.other)} />}
              {c && (
                <div className="mt-2 border-t border-line pt-2">
                  <p className="text-[13px] text-ink-2">الالتزام بالوقت (متوسط آخر {summary.weeks} أسابيع)</p>
                  <Meter
                    value={c.weeklyAverage}
                    max={c.declared}
                    status={c.declared === 0 ? "warning" : c.pct >= 70 ? "good" : c.pct >= 40 ? "warning" : "critical"}
                    caption={c.declared > 0 ? `${hours(c.weeklyAverage)} أسبوعياً من ${hours(c.declared)} معلنة (${pct(c.pct)})` : "لم تُحدَّد ساعات أسبوعية"}
                  />
                </div>
              )}
              {pocket > 0 && (
                <p className="mt-3 text-xs leading-relaxed text-ink-3">
                  دفع من جيبه {fmt(pocket)} مصروفات للشركة. لا تُحسب هنا لأن التسوية تعيدها له؛ إن اتفقتما أن تبقى رأس مال فسجّلاها مساهمةً نقدية.
                </p>
              )}
            </div>
          );
        })}
      </div>

      <Card flush title="سجل المساهمات" description="المال والأصول المسجّلة يدوياً">
        {entries.length === 0 ? (
          <EmptyState
            icon={<Gem size={20} />}
            title="لا مساهمات مسجّلة"
            description="سجّلا هنا المنصات التي بناها كل منكما قبل الشركة وقيمتها المتفق عليها، وأي مال دُفع كرأس مال."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>التاريخ</th>
                  <th>الشريك</th>
                  <th>الوصف</th>
                  <th>النوع</th>
                  <th className="cell-num">القيمة</th>
                  <th className="cell-actions" />
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap text-ink-2">{date(e.date)}</td>
                    <td className="whitespace-nowrap">{e.partnerName}</td>
                    <td className="min-w-44">
                      <span className="font-medium">{e.title}</span>
                      {e.notes && <span className="block text-xs text-ink-3">{e.notes}</span>}
                    </td>
                    <td>
                      <Badge tone={e.kind === "asset" ? "primary" : e.kind === "cash" ? "success" : "neutral"}>{CONTRIBUTION_KINDS[e.kind as ContributionKindKey]}</Badge>
                    </td>
                    <td className="cell-num font-semibold">{fmt(e.value)}</td>
                    <td className="cell-actions">
                      {isAdmin && (
                        <div className="flex items-center">
                          <Modal trigger={<Pencil size={15} />} triggerClassName="btn btn-ghost btn-icon text-ink-3" triggerLabel="تعديل" title="تعديل مساهمة">
                            <ContributionForm contribution={e} partners={options} today={today} />
                          </Modal>
                          <DeleteButton action={deleteContribution.bind(null, e.id)} confirm={`حذف «${e.title}» من سجل المساهمات؟`} />
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
