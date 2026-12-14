import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, Plus, Repeat2 } from "lucide-react";
import { BarList } from "@/components/charts";
import { DeleteButton } from "@/components/form";
import { Modal } from "@/components/modal";
import { Badge, Card, EmptyState, PageHeader, Stat } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { cycles, date, money, todayISO } from "@/lib/format";
import { listPartners, partnerOptions } from "@/modules/core/queries";
import { clientOptions } from "@/modules/crm/queries";
import { listServices } from "@/modules/pricing/queries";
import { projectOptions } from "@/modules/projects/queries";
import { deleteSubscription } from "@/modules/subscriptions/actions";
import { RenewalForm, SubscriptionForm } from "@/modules/subscriptions/components/forms";
import { BILLING_STATES, SUBSCRIPTION_STATUSES, SUB_CYCLES } from "@/modules/subscriptions/constants";
import { subscriptionSummary } from "@/modules/subscriptions/queries";

export const metadata: Metadata = { title: "الاشتراكات" };

export default async function SubscriptionsPage() {
  const user = await requireUser();
  const [summary, clients, services, projects, partners] = await Promise.all([
    subscriptionSummary(),
    clientOptions(),
    listServices(),
    projectOptions(),
    listPartners(),
  ]);
  const today = todayISO();
  // المنصات أولاً، ثم بقية الخدمات (باقة الشريك التقني منها).
  const products = [...services.filter((s) => s.kind === "product"), ...services.filter((s) => s.kind !== "product")].map((s) => ({ value: s.id, label: s.name }));
  const owners = partnerOptions(partners);
  const fmt = (n: number) => money(n, { digits: 0 });
  const formProps = { clients, products, projects, today };

  return (
    <>
      <PageHeader
        title="الاشتراكات"
        description="الإيراد المتكرر: اشتراكات المنصات وباقات الشريك التقني. موعد الاستحقاق يتقدّم تلقائياً مع كل دفعة تُسجَّل."
        actions={
          <Modal trigger={<><Plus size={17} /> اشتراك</>} title="اشتراك جديد" autoOpenParam="subscription" wide>
            <SubscriptionForm {...formProps} />
          </Modal>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="الإيراد الشهري المتكرر" value={fmt(summary.mrr)} hint={`سنوياً ${fmt(summary.arr)}`} />
        <Stat label="اشتراكات فعّالة" value={summary.active} hint={summary.trial ? `و${summary.trial} في التجربة` : "لا اشتراكات تجريبية"} />
        <Stat
          label="متأخرات"
          value={fmt(summary.overdueTotal)}
          tone={summary.overdueTotal > 0 ? "danger" : undefined}
          hint={summary.overdue.length ? `${summary.overdue.length} اشتراك متأخر` : "لا شيء متأخر"}
        />
        <Stat label="تستحق خلال أسبوع" value={summary.dueSoon.length} hint={summary.dueSoon.length ? fmt(summary.dueSoon.reduce((s, r) => s + r.amount, 0)) : undefined} />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Card flush className="lg:col-span-2" title="كل الاشتراكات" description="المتأخر أولاً، ثم الأقرب استحقاقاً">
          {summary.rows.length === 0 ? (
            <EmptyState
              icon={<Repeat2 size={20} />}
              title="لا اشتراكات بعد"
              description="أضف عملاء المنصات وباقات الشريك التقني ليظهر الإيراد المتكرر وتنبيهات التجديد."
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>العميل</th>
                    <th>الاستحقاق</th>
                    <th className="cell-num">السعر</th>
                    <th className="cell-actions" />
                  </tr>
                </thead>
                <tbody>
                  {summary.rows.map((r) => {
                    const state = BILLING_STATES[r.billing.state];
                    const status = SUBSCRIPTION_STATUSES[r.status];
                    return (
                      <tr key={r.id}>
                        <td className="min-w-44">
                          <span className="font-medium">{r.clientName ?? r.projectName ?? "—"}</span>
                          <span className="block text-xs text-ink-3">
                            {[r.serviceName, r.plan].filter(Boolean).join(" · ") || "—"}
                            {r.projectId && (
                              <>
                                {" · "}
                                <Link href={`/projects/${r.projectId}`} className="hover:underline">
                                  المشروع
                                </Link>
                              </>
                            )}
                          </span>
                          {r.status !== "active" && (
                            <span className="mt-1 block">
                              <Badge tone={status.tone}>{status.label}</Badge>
                            </span>
                          )}
                        </td>
                        <td className="text-ink-2">
                          {r.billing.nextDue && <span className="block text-[13px] whitespace-nowrap">{date(r.billing.nextDue)}</span>}
                          <span className="mt-1 block">
                            <Badge tone={state.tone}>
                              {r.billing.state === "overdue" ? `متأخر ${cycles(r.billing.periodsLate)}` : state.label}
                            </Badge>
                          </span>
                          {r.billing.amountDue > 0 && <span className="mt-0.5 block text-xs font-semibold text-danger">مستحق {fmt(r.billing.amountDue)}</span>}
                        </td>
                        <td className="cell-num">
                          <span className="font-semibold">{fmt(r.amount)}</span>
                          <span className="block text-xs text-ink-3">{SUB_CYCLES[r.cycle]}</span>
                        </td>
                        <td className="cell-actions">
                          <div className="flex items-center">
                            {(r.status === "active" || r.status === "trial") && (
                              <Modal trigger="تجديد" triggerClassName="btn btn-secondary btn-sm me-1" title={`دفعة تجديد: ${r.clientName ?? r.plan}`}>
                                <RenewalForm
                                  subscriptionId={r.id}
                                  amount={r.billing.amountDue > 0 ? r.billing.amountDue : r.amount}
                                  partners={owners}
                                  myPartnerId={user.partnerId}
                                  today={today}
                                />
                              </Modal>
                            )}
                            <Modal trigger={<Pencil size={15} />} triggerClassName="btn btn-ghost btn-icon text-ink-3" triggerLabel="تعديل" title="تعديل اشتراك" wide>
                              <SubscriptionForm subscription={r} {...formProps} />
                            </Modal>
                            <DeleteButton action={deleteSubscription.bind(null, r.id)} confirm="حذف الاشتراك؟ دفعاته تبقى إيراداً مسجّلاً." />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="الإيراد المتكرر حسب المنتج" description="شهرياً، من الاشتراكات الفعّالة">
          {summary.byProduct.length ? <BarList items={summary.byProduct} /> : <p className="text-sm text-ink-3">لا اشتراكات فعّالة.</p>}
        </Card>
      </div>
    </>
  );
}
