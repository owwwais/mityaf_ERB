import type { Metadata } from "next";
import Link from "next/link";
import { LifeBuoy, Pencil, Plus } from "lucide-react";
import { ChipFilter } from "@/components/filters";
import { DeleteButton } from "@/components/form";
import { Modal } from "@/components/modal";
import { Badge, Card, EmptyState, PageHeader, Stat, cx } from "@/components/ui";
import { clock, dateShort, num, pct, riyadhDay } from "@/lib/format";
import { listPartners, partnerOptions } from "@/modules/core/queries";
import { clientOptions } from "@/modules/crm/queries";
import { projectOptions } from "@/modules/projects/queries";
import { deleteTicket } from "@/modules/support/actions";
import { TicketActions, TicketForm, statusMeta, type TicketLookups } from "@/modules/support/components/forms";
import { listTickets } from "@/modules/support/queries";
import { CHANNELS, DEFAULT_SLA_HOURS, PRIORITIES, slaLabel, type Channel, type Priority, type SlaState } from "@/modules/support/sla";

export const metadata: Metadata = { title: "الدعم" };

const SLA_TONE: Record<SlaState, string> = {
  on_track: "text-ink-2",
  at_risk: "font-semibold text-warning",
  breached: "font-semibold text-danger",
  paused: "text-ink-3",
  met: "text-success",
  missed: "text-danger",
};

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const [{ show }, data, clients, projects, partners] = await Promise.all([searchParams, listTickets(), clientOptions(), projectOptions(), listPartners()]);
  const { tickets, summary } = data;
  const lookups: TicketLookups = { clients, projects, partners: partnerOptions(partners), slaHours: { ...DEFAULT_SLA_HOURS, ...data.slaHours } };
  const rows = show === "all" ? tickets : show === "resolved" ? tickets.filter((t) => t.resolvedAt) : tickets.filter((t) => !t.resolvedAt);
  const resolvedCount = tickets.length - summary.open;

  return (
    <>
      <PageHeader
        title="الدعم"
        description="طلبات العملاء بعد التسليم، ومهلة حل كل طلب حسب أولويته. الانتظار على العميل يوقف المهلة."
        actions={
          <Modal trigger={<><Plus size={17} /> طلب دعم</>} title="طلب دعم جديد" autoOpenParam="ticket" wide>
            <TicketForm lookups={lookups} />
          </Modal>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="طلبات مفتوحة" value={summary.open} hint={summary.atRisk > 0 ? `${summary.atRisk} يقترب من موعده` : "لا شيء يقترب من موعده"} tone={summary.atRisk > 0 ? "warning" : undefined} />
        <Stat label="متأخرة عن المهلة" value={summary.breached} tone={summary.breached > 0 ? "danger" : undefined} hint={summary.breached > 0 ? "تحتاج رداً الآن" : "كل المفتوح ضمن مهلته"} />
        <Stat
          label="متوسط أول رد"
          value={summary.avgFirstResponseHours == null ? "—" : `${num(summary.avgFirstResponseHours, 1)} س`}
          hint="آخر 90 يوماً"
        />
        <Stat label="حُلّ في الموعد" value={summary.metPct == null ? "—" : pct(summary.metPct)} hint={summary.resolvedInWindow ? `من ${summary.resolvedInWindow} طلب حُلّ في 90 يوماً` : "لم يُحل طلب بعد"} />
      </div>

      <Card
        flush
        title={
          <ChipFilter
            name="show"
            allLabel={`المفتوحة (${summary.open})`}
            options={[
              { value: "resolved", label: `المحلولة (${resolvedCount})` },
              { value: "all", label: "الكل" },
            ]}
          />
        }
        actions={
          <Link href="/settings?tab=company#sla" className="text-xs font-semibold text-primary-ink hover:underline">
            المهل: عاجل {lookups.slaHours.urgent} س · مرتفع {lookups.slaHours.high} س · عادي {lookups.slaHours.normal} س · منخفض {lookups.slaHours.low} س
          </Link>
        }
      >
        {rows.length === 0 ? (
          <EmptyState
            icon={<LifeBuoy size={20} />}
            title={show ? "لا طلبات هنا" : "لا طلبات مفتوحة"}
            description={show ? "غيّر التصفية لرؤية بقية الطلبات." : "سجّل كل طلب يصل من عميل، ولو عبر واتساب، ليُعرف متى حُلّ."}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>الطلب</th>
                  <th className="max-md:hidden">الأولوية</th>
                  <th className="max-md:hidden">الحالة</th>
                  <th>المهلة</th>
                  <th className="max-lg:hidden">المسؤول</th>
                  <th className="cell-actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => {
                  const p = PRIORITIES[t.priority as Priority] ?? PRIORITIES.normal;
                  const st = statusMeta(t.status);
                  return (
                    <tr key={t.id} id={`ticket-${t.id}`}>
                      <td className="md:min-w-64">
                        <span className="font-medium">{t.title}</span>
                        <span className="block text-xs text-ink-3">
                          {t.clientId ? (
                            <Link href={`/clients/${t.clientId}`} className="hover:underline">
                              {t.clientName}
                            </Link>
                          ) : (
                            "بلا عميل"
                          )}
                          {t.projectName && ` · ${t.projectName}`} · {CHANNELS[t.channel as Channel] ?? t.channel} · {dateShort(riyadhDay(t.openedAt))}
                        </span>
                        {t.details && <span className="mt-1 line-clamp-2 block text-[13px] text-ink-2">{t.details}</span>}
                        {t.resolution && <span className="mt-1 block text-[13px] text-success">الحل: {t.resolution}</span>}
                        <span className="mt-1.5 flex flex-wrap gap-1.5 md:hidden">
                          <Badge tone={p.tone}>{p.label}</Badge>
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </span>
                        <div className="mt-2">
                          <TicketActions id={t.id} status={t.status} />
                        </div>
                      </td>
                      <td className="max-md:hidden">
                        <Badge tone={p.tone}>{p.label}</Badge>
                      </td>
                      <td className="max-md:hidden">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                      <td className="whitespace-nowrap">
                        <span className={cx("text-[13px]", SLA_TONE[t.sla.state])}>{slaLabel(t.sla)}</span>
                        {!t.resolvedAt && t.sla.state !== "paused" && <span className="block text-xs text-ink-3">حتى {dateShort(riyadhDay(t.sla.dueAt))} {clock(t.sla.dueAt)}</span>}
                      </td>
                      <td className="text-ink-2 max-lg:hidden">{t.assigneeName ?? "—"}</td>
                      <td className="cell-actions">
                        <div className="flex items-center">
                          <Modal trigger={<Pencil size={15} />} triggerClassName="btn btn-ghost btn-icon text-ink-3" triggerLabel="تعديل" title="تعديل طلب دعم" wide>
                            <TicketForm ticket={t} lookups={lookups} />
                          </Modal>
                          <DeleteButton action={deleteTicket.bind(null, t.id)} confirm={`حذف طلب «${t.title}»؟`} />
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
    </>
  );
}
