import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeftRight,
  BadgeCheck,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Eye,
  FolderKanban,
  HandCoins,
  LifeBuoy,
  Mail,
  MessageCircle,
  MessagesSquare,
  Pencil,
  Phone,
  Send,
  StickyNote,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { DeleteButton } from "@/components/form";
import { Modal } from "@/components/modal";
import { Badge, Card, EmptyState, PageHeader, Row, Stat, cx } from "@/components/ui";
import { clock, date, dateShort, dayLabel, money, todayISO } from "@/lib/format";
import { getSettings, listPartners, partnerOptions } from "@/modules/core/queries";
import { deleteClientActivity } from "@/modules/crm/actions";
import { ActivityForm, ClientForm } from "@/modules/crm/components/forms";
import { SOURCES, stageMeta, type Source } from "@/modules/crm/constants";
import { telHref, whatsappHref } from "@/modules/crm/contact";
import { clientOptions, getClientDetail } from "@/modules/crm/queries";
import type { TimelineEvent } from "@/modules/crm/timeline";
import { QUOTE_STATUSES, type QuoteStatus } from "@/modules/pricing/model";
import { projectStatusMeta } from "@/modules/projects/constants";
import { projectOptions } from "@/modules/projects/queries";
import { TicketForm, statusMeta } from "@/modules/support/components/forms";
import { DEFAULT_SLA_HOURS } from "@/modules/support/sla";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const detail = await getClientDetail(id).catch(() => null);
  return { title: detail?.client.name ?? "عميل" };
}

const ICONS: Record<string, LucideIcon> = {
  "activity:call": Phone,
  "activity:whatsapp": MessageCircle,
  "activity:meeting": Users,
  "activity:email": Mail,
  "activity:note": StickyNote,
  stage: ArrowLeftRight,
  created: UserPlus,
  "quote:created": Calculator,
  "quote:sent": Send,
  "quote:viewed": Eye,
  "quote:accepted": BadgeCheck,
  project: FolderKanban,
  payment: HandCoins,
  "ticket:opened": LifeBuoy,
  "ticket:resolved": CheckCircle2,
};
const ACCENT: Partial<Record<string, string>> = {
  "quote:accepted": "bg-success-soft text-success",
  payment: "bg-success-soft text-success",
  stage: "bg-primary-soft text-primary-ink",
  "ticket:opened": "bg-warning-soft text-warning",
};

function TimelineItem({ e }: { e: TimelineEvent }) {
  const k = e.sub ? `${e.kind}:${e.sub}` : e.kind;
  const Icon = ICONS[k] ?? ICONS[e.kind] ?? StickyNote;
  const body = (
    <>
      <p className={cx("text-sm leading-relaxed", e.kind === "activity" ? "text-ink" : "font-medium text-ink-strong")}>{e.title}</p>
      <p className="mt-0.5 text-xs text-ink-3">
        {[e.detail, e.by, e.kind !== "activity" && e.kind !== "payment" ? clock(new Date(e.at)) : null].filter(Boolean).join(" · ")}
      </p>
    </>
  );
  return (
    <li className="relative flex gap-3 ps-1">
      <span className={cx("z-10 mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-surface", ACCENT[k])} aria-hidden>
        <Icon size={15} />
      </span>
      <div className="min-w-0 flex-1 pb-5">
        {e.href ? (
          <Link href={e.href} className="block rounded-sm hover:bg-surface-2/60">
            {body}
          </Link>
        ) : (
          body
        )}
      </div>
      {e.amount != null && e.amount > 0 && <span className={cx("shrink-0 text-sm font-semibold", e.kind === "payment" ? "text-success" : "text-ink-2")}>{money(e.amount, { digits: 0 })}</span>}
      {e.activityId && (
        <span className="shrink-0">
          <DeleteButton action={deleteClientActivity.bind(null, e.activityId)} confirm="حذف هذا التواصل من السجل؟" />
        </span>
      )}
    </li>
  );
}

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [detail, partners, clients, projects, settings] = await Promise.all([getClientDetail(id), listPartners(), clientOptions(), projectOptions(), getSettings()]);
  if (!detail) notFound();
  const { client, timeline } = detail;
  const meta = stageMeta(client.stage);
  const today = todayISO();
  const overdue = meta.open && client.followUpDate != null && client.followUpDate <= today;
  const wa = whatsappHref(client.phone);
  const tel = telHref(client.phone);
  const openTickets = detail.tickets.filter((t) => !t.resolvedAt);
  const ticketLookups = { clients, projects, partners: partnerOptions(partners), slaHours: { ...DEFAULT_SLA_HOURS, ...settings.slaHours } };

  const days: { day: string; events: TimelineEvent[] }[] = [];
  for (const e of timeline) {
    const last = days[days.length - 1];
    if (last?.day === e.day) last.events.push(e);
    else days.push({ day: e.day, events: [e] });
  }

  return (
    <>
      <Link href="/clients" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-3 hover:text-ink">
        <ChevronRight size={15} aria-hidden /> العملاء
      </Link>
      <PageHeader
        title={client.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={meta.tone}>{meta.label}</Badge>
            <span>{[client.contactName, client.sector].filter(Boolean).join(" · ") || "بلا جهة اتصال"}</span>
            <span className="text-ink-3">· {SOURCES[client.source as Source] ?? client.source}</span>
            {client.ownerName && <span className="text-ink-3">· المسؤول: {client.ownerName}</span>}
          </span>
        }
        actions={
          <>
            <Modal trigger={<><MessagesSquare size={16} /> تسجيل تواصل</>} triggerClassName="btn btn-primary" title={`تواصل مع ${client.name}`} wide>
              <ActivityForm client={client} />
            </Modal>
            <Link href={`/pricing/new?client=${client.id}`} className="btn btn-secondary">
              <Calculator size={16} /> عرض سعر
            </Link>
            <Modal trigger={<Pencil size={16} />} triggerClassName="btn btn-secondary btn-icon h-10 w-10" triggerLabel="تعديل بيانات العميل" title="تعديل عميل" wide>
              <ClientForm client={client} owners={partnerOptions(partners)} />
            </Modal>
          </>
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <Stat label="القيمة المتوقعة" value={client.expectedValue > 0 ? money(client.expectedValue, { digits: 0 }) : "—"} hint={meta.open ? "فرصة مفتوحة" : meta.label} />
        <Stat label="حُصّل منه" value={money(detail.collected, { digits: 0 })} tone={detail.collected > 0 ? "success" : undefined} hint={`${detail.projects.length} مشروع · ${detail.subscriptions.length} اشتراك`} />
        <Stat
          label="آخر تواصل"
          value={detail.lastContact ? dayLabel(detail.lastContact) : "—"}
          hint={detail.lastContact ? sinceLabel(Math.max(Math.round((Date.parse(today) - Date.parse(detail.lastContact)) / 86_400_000), 0)) : "لم يُسجَّل تواصل بعد"}
        />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="الخط الزمني" description="كل ما حدث مع العميل: التواصل، والعروض، والمشاريع، والدفعات، والدعم">
          {timeline.length <= 1 && (
            <p className="mb-4 rounded-sm bg-surface-2 px-3 py-2.5 text-sm text-ink-2">سجّل أول تواصل مع العميل ليبدأ خطه الزمني: مكالمة، رسالة واتساب، أو اجتماع.</p>
          )}
          <div className="space-y-4">
            {days.map((d) => (
              <section key={d.day}>
                <h3 className="eyebrow mb-2.5">{dayLabel(d.day)}</h3>
                <ol className="relative before:absolute before:inset-y-2 before:start-[1.3rem] before:w-px before:bg-line">
                  {d.events.map((e) => (
                    <TimelineItem key={e.key} e={e} />
                  ))}
                </ol>
              </section>
            ))}
          </div>
        </Card>

        <div className="space-y-5">
          <Card title="الخطوة التالية">
            <p className={cx("text-sm leading-relaxed", client.nextStep ? "text-ink" : "text-ink-3")}>{client.nextStep || "لم تُحدَّد خطوة تالية."}</p>
            {client.followUpDate && meta.open && (
              <p className={cx("mt-2 flex items-center gap-1.5 text-sm", overdue ? "font-semibold text-warning" : "text-ink-2")}>
                <CalendarClock size={15} aria-hidden /> {dayLabel(client.followUpDate)}
                {overdue && " · حان موعدها"}
              </p>
            )}
            {client.need && (
              <div className="mt-4 border-t border-line pt-3">
                <p className="eyebrow mb-1">الاحتياج كما أكّده</p>
                <p className="text-sm leading-relaxed text-ink-2">{client.need}</p>
              </div>
            )}
            {(client.interviewedAt || client.painConfirmed != null || client.needsTaxInvoice != null) && (
              <div className="mt-4 border-t border-line pt-3">
                <p className="eyebrow mb-1">
                  <Link href="/plan" className="hover:underline">
                    مقابلة الاكتشاف
                  </Link>
                  {client.interviewedAt && ` · ${date(client.interviewedAt)}`}
                </p>
                <ul className="space-y-0.5 text-[13px] text-ink-2">
                  {client.painConfirmed != null && <li>{client.painConfirmed ? "يؤكد أن طريقته الحالية تكلفه" : "لا يرى تكلفة تُذكر في طريقته الحالية"}</li>}
                  {client.needsTaxInvoice != null && <li>{client.needsTaxInvoice ? "يحتاج فاتورة ضريبية" : "لا يحتاج فاتورة ضريبية"}</li>}
                </ul>
              </div>
            )}
          </Card>

          <Card title="التواصل">
            <div className="divide-y divide-line">
              {client.contactName && <Row label="جهة الاتصال" value={client.contactName} />}
              {client.phone && (
                <Row
                  label="الهاتف"
                  value={
                    <span className="inline-flex items-center gap-2" dir="ltr">
                      {tel ? (
                        <a href={tel} className="text-primary-ink hover:underline">
                          {client.phone}
                        </a>
                      ) : (
                        client.phone
                      )}
                      {wa && (
                        <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-icon size-7 text-success" aria-label="واتساب" title="واتساب">
                          <MessageCircle size={15} />
                        </a>
                      )}
                    </span>
                  }
                />
              )}
              {client.email && (
                <Row
                  label="البريد"
                  value={
                    <a href={`mailto:${client.email}`} className="text-primary-ink hover:underline" dir="ltr">
                      {client.email}
                    </a>
                  }
                />
              )}
              {client.interest && <Row label="مهتم بـ" value={client.interest} />}
              {client.vatNumber && <Row label="الرقم الضريبي" value={<span dir="ltr" className="font-mono text-[13px]">{client.vatNumber}</span>} />}
              {client.address && <Row label="العنوان" value={client.address} />}
              <Row label="أُضيف" value={date(client.createdAt.toISOString())} muted />
            </div>
            {client.notes && <p className="mt-3 border-t border-line pt-3 text-[13px] leading-relaxed text-ink-2">{client.notes}</p>}
          </Card>

          <Card
            flush
            title="الدعم"
            actions={
              <Modal trigger={<>طلب دعم</>} triggerClassName="btn btn-secondary btn-sm" title={`طلب دعم لـ ${client.name}`} wide>
                <TicketForm lookups={ticketLookups} clientId={client.id} />
              </Modal>
            }
          >
            {detail.tickets.length === 0 ? (
              <p className="px-5 py-4 text-sm text-ink-3">لا طلبات دعم.</p>
            ) : (
              <ul className="divide-y divide-line">
                {(openTickets.length ? openTickets : detail.tickets.slice(0, 3)).map((t) => (
                  <li key={t.id}>
                    <Link href={`/support${t.resolvedAt ? "?show=all" : ""}#ticket-${t.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2/60">
                      <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
                      <Badge tone={statusMeta(t.status).tone}>{statusMeta(t.status).label}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {detail.projects.length > 0 || detail.quotes.length > 0 || detail.subscriptions.length > 0 ? (
            <Card flush title="الأعمال">
              <ul className="divide-y divide-line">
                {detail.projects.map((p) => (
                  <li key={p.id}>
                    <Link href={`/projects/${p.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2/60">
                      <FolderKanban size={15} className="shrink-0 text-ink-3" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{p.name}</span>
                        <span className="block text-xs text-ink-3">
                          حُصّل {money(p.collected, { digits: 0 })}
                          {p.billing === "one_time" && ` من ${money(p.price, { digits: 0 })}`}
                        </span>
                      </span>
                      <Badge tone={projectStatusMeta(p.status).tone}>{projectStatusMeta(p.status).label}</Badge>
                    </Link>
                  </li>
                ))}
                {detail.quotes.map((q) => {
                  const s = QUOTE_STATUSES[q.status as QuoteStatus];
                  return (
                    <li key={q.id}>
                      <Link href={`/pricing/${q.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2/60">
                        <Calculator size={15} className="shrink-0 text-ink-3" aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{q.title}</span>
                          <span className="block text-xs text-ink-3">
                            <span dir="ltr">{q.number}</span> · {money(q.price, { digits: 0 })} · {dateShort(q.createdAt.toISOString())}
                          </span>
                        </span>
                        {s && <Badge tone={s.tone}>{s.label}</Badge>}
                      </Link>
                    </li>
                  );
                })}
                {detail.subscriptions.map((s) => (
                  <li key={s.id}>
                    <Link href="/subscriptions" className="flex items-center gap-3 px-5 py-3 hover:bg-surface-2/60">
                      <HandCoins size={15} className="shrink-0 text-ink-3" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-sm">{s.plan || "اشتراك"}</span>
                      <span className="text-sm text-ink-2">{money(s.amount, { digits: 0 })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <Card title="الأعمال">
              <EmptyState icon={<Calculator size={18} />} title="لا عروض ولا مشاريع بعد" description="حين يصبح الاحتياج واضحاً، جهّز له عرض سعر." />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

/** «منذ كم» بصيغة عربية سليمة للأعداد الصغيرة. */
function sinceLabel(days: number): string {
  if (days === 0) return "تواصلتم اليوم";
  if (days === 1) return "منذ يوم";
  if (days === 2) return "منذ يومين";
  if (days <= 10) return `منذ ${days} أيام`;
  return `منذ ${days} يوماً`;
}
