import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Plus } from "lucide-react";
import { Modal } from "@/components/modal";
import { Alert, Badge, Card, EmptyState, PageHeader, Stat } from "@/components/ui";
import { date, money, riyadhDay, todayISO } from "@/lib/format";
import { ManualInvoiceForm } from "@/modules/documents/components/forms";
import { quarterOf } from "@/modules/documents/invoice";
import { billingSetup, listInvoices, vatSummary } from "@/modules/documents/queries";
import { getFormLookups } from "@/modules/finance/lookups";

export const metadata: Metadata = { title: "الفواتير" };

export default async function InvoicesPage() {
  const today = todayISO();
  const quarter = quarterOf(today);
  const [rows, billing, lookups, summary] = await Promise.all([listInvoices(), billingSetup(), getFormLookups({ withClients: true }), vatSummary(quarter.from, quarter.to)]);
  const settingsLink = (
    <Link href="/settings#billing" className="font-semibold underline">
      بيانات الفوترة
    </Link>
  );

  return (
    <>
      <PageHeader
        title="الفواتير"
        description="كل فاتورة وإشعار دائن بتسلسل واحد، محفوظة كما صدرت: لا تُعدَّل ولا تُحذف."
        actions={
          <Modal
            trigger={
              <>
                <Plus size={17} /> فاتورة جديدة
              </>
            }
            title="فاتورة مستقلة"
            description="لمبلغ مستحق قبل تحصيله أو خدمة بلا دفعة مسجّلة. لفاتورة دفعة مستلمة استخدم أيقونة المستندات في صفحة الإيرادات."
            wide
            autoOpenParam="invoice"
          >
            {billing.ready ? (
              <ManualInvoiceForm clients={lookups.clients ?? []} projects={lookups.projects} today={today} taxable={billing.taxable} vatPct={billing.vatPct} />
            ) : (
              <Alert level="warning">
                قبل أول فاتورة ضريبية أكمل: {billing.missing.join("، ")}. {settingsLink}
              </Alert>
            )}
          </Modal>
        }
      />

      {!billing.ready ? (
        <div className="mb-5">
          <Alert level="warning" title="الفوترة غير جاهزة">
            ضريبة القيمة المضافة مفعّلة في إعدادات التسعير، لكن ينقص: {billing.missing.join("، ")}. {settingsLink}
          </Alert>
        </div>
      ) : (
        !billing.taxable && (
          <div className="mb-5">
            <Alert level="info">
              الشركة غير مسجّلة في ضريبة القيمة المضافة، فتصدر الفواتير بلا ضريبة ولا رمز استجابة. عند التسجيل فعّل الضريبة في إعدادات التسعير وأدخل الرقم الضريبي في {settingsLink}.
            </Alert>
          </div>
        )
      )}

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Stat label={`مبيعات ${quarter.label} قبل الضريبة`} value={money(summary.sales, { digits: 0 })} hint="الفواتير ناقص الإشعارات الدائنة، بتاريخ التوريد" />
        <Stat
          label={`ضريبة ${quarter.label}`}
          value={money(summary.vat)}
          hint={billing.taxable ? "ما يُورَّد للهيئة في الإقرار الربعي" : "غير مسجّلة في الضريبة"}
        />
        <Stat label="مستندات صادرة" value={String(rows.length)} hint="فواتير وإشعارات دائنة" />
      </div>

      <Card flush>
        {rows.length === 0 ? (
          <EmptyState
            icon={<FileText size={20} />}
            title="لا فواتير بعد"
            description="أصدر فاتورة لدفعة مستلمة من صفحة الإيرادات (أيقونة المستندات بجانب الدفعة)، أو فاتورة مستقلة من هنا."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>الرقم</th>
                  <th className="max-md:hidden">التاريخ</th>
                  <th>المشتري</th>
                  <th className="cell-num">الإجمالي</th>
                  <th className="max-md:hidden">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const status =
                    r.kind === "credit_note" ? (
                      <Badge tone="warning">يلغي {r.refNumber}</Badge>
                    ) : r.creditNoteNumber ? (
                      <Badge tone="danger">ملغاة بـ {r.creditNoteNumber}</Badge>
                    ) : (
                      <Badge tone="success">سارية</Badge>
                    );
                  return (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap">
                        <Link href={`/invoice/${r.id}`} dir="ltr" className="font-mono text-[13px] font-semibold hover:underline">
                          {r.number}
                        </Link>
                      </td>
                      <td className="whitespace-nowrap text-ink-2 max-md:hidden">{date(riyadhDay(r.issuedAt))}</td>
                      <td className="md:min-w-48">
                        <span className="font-medium">{r.buyer.name}</span>
                        {r.description && <span className="block text-xs text-ink-3">{r.description}</span>}
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-3 md:hidden">
                          {date(riyadhDay(r.issuedAt))} {status}
                        </span>
                      </td>
                      <td className={r.kind === "credit_note" ? "cell-num text-ink-2" : "cell-num font-semibold"}>
                        {money(r.kind === "credit_note" ? -r.total : r.total)}
                        {r.taxable && <span className="block text-xs font-normal text-ink-3">ضريبة {money(r.vatTotal)}</span>}
                      </td>
                      <td className="max-md:hidden">{status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
