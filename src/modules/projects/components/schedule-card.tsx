import { CalendarClock, Pencil, Plus } from "lucide-react";
import { ActionButton, DeleteButton } from "@/components/form";
import { Modal } from "@/components/modal";
import { Alert, Badge, Card, EmptyState } from "@/components/ui";
import { date, days, money, num } from "@/lib/format";
import { PaymentForm, type FormLookups } from "../../finance/components/forms";
import { deleteInstallment, generateSchedule } from "../actions";
import { INSTALLMENT_STATUSES } from "../constants";
import type { Installment } from "@/db/schema";
import type { ScheduleStatus } from "../installments";
import { InstallmentForm } from "./forms";

/** جدول دفعات المشروع: ما اتُّفق عليه، وما وصل، وما تأخر. */
export function ScheduleCard({
  project,
  schedule,
  lookups,
  downPaymentPct,
}: {
  project: { id: string; price: number; dueDate: string | null };
  schedule: ScheduleStatus<Installment>;
  lookups: FormLookups;
  downPaymentPct: number;
}) {
  const { items } = schedule;
  const kindFor = (index: number) => (items.length > 1 && index === 0 ? "down_payment" : index === items.length - 1 ? "final" : "milestone");

  return (
    <Card
      flush
      title="جدول الدفعات"
      description={items.length ? `وصل ${money(schedule.paid, { digits: 0 })} من ${money(schedule.total, { digits: 0 })}` : "متى يدفع العميل، وكم"}
      actions={
        <Modal trigger={<><Plus size={15} /> قسط</>} triggerClassName="btn btn-secondary btn-sm" title="قسط جديد">
          <InstallmentForm projectId={project.id} suggestedAmount={Math.round(-schedule.mismatch * 100) / 100} />
        </Modal>
      }
    >
      {items.length === 0 ? (
        <EmptyState
          icon={<CalendarClock size={20} />}
          title="لا جدول دفعات"
          description={`الافتراضي: ${num(downPaymentPct, 0)}٪ عند التعاقد والباقي عند التسليم. يمكنك تعديله بعد إنشائه.`}
          action={
            project.price > 0 ? (
              <ActionButton action={generateSchedule.bind(null, project.id)} className="btn btn-primary btn-sm">
                إنشاء الجدول الافتراضي
              </ActionButton>
            ) : undefined
          }
        />
      ) : (
        <>
          {Math.abs(schedule.mismatch) >= 1 && (
            <div className="border-b border-line p-4">
              <Alert level="warning">
                مجموع الأقساط {money(schedule.total, { digits: 0 })} {schedule.mismatch > 0 ? "أكبر" : "أقل"} من سعر المشروع {money(project.price, { digits: 0 })} بـ{" "}
                {money(Math.abs(schedule.mismatch), { digits: 0 })}.
              </Alert>
            </div>
          )}
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>القسط</th>
                  <th>الاستحقاق</th>
                  <th className="cell-num">المبلغ</th>
                  <th className="cell-actions" />
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => {
                  const meta = INSTALLMENT_STATUSES[item.status];
                  return (
                    <tr key={item.id}>
                      <td className="min-w-40">
                        <span className="font-medium">{item.title}</span>
                        {item.notes && <span className="block text-xs text-ink-3">{item.notes}</span>}
                      </td>
                      <td className="text-ink-2">
                        <span className="block text-[13px] whitespace-nowrap">
                          {item.dueDate ? date(item.dueDate) : item.effectiveDue ? `عند التسليم · ${date(item.effectiveDue)}` : "عند التسليم"}
                        </span>
                        <span className="mt-1 block">
                          <Badge tone={meta.tone}>{item.status === "overdue" ? `متأخر ${days(item.daysLate)}` : meta.label}</Badge>
                        </span>
                      </td>
                      <td className="cell-num">
                        <span className="font-semibold">{money(item.amount, { digits: 0 })}</span>
                        {item.status === "partial" || (item.status === "overdue" && item.paid > 0) ? (
                          <span className="block text-xs text-ink-3">متبقٍّ {money(item.remaining, { digits: 0 })}</span>
                        ) : null}
                      </td>
                      <td className="cell-actions">
                        <div className="flex items-center">
                          {item.remaining > 0 && (
                            <Modal trigger="استلام" triggerClassName="btn btn-secondary btn-sm me-1" title={`استلام: ${item.title}`}>
                              <PaymentForm lookups={lookups} projectId={project.id} installment={{ id: item.id, remaining: item.remaining, kind: kindFor(index) }} />
                            </Modal>
                          )}
                          <Modal trigger={<Pencil size={15} />} triggerClassName="btn btn-ghost btn-icon text-ink-3" triggerLabel="تعديل القسط" title="تعديل القسط">
                            <InstallmentForm projectId={project.id} installment={item} />
                          </Modal>
                          <DeleteButton action={deleteInstallment.bind(null, item.id)} confirm={`حذف قسط «${item.title}»؟ الدفعات المسجّلة تبقى.`} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
