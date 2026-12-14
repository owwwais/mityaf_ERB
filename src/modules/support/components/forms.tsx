import { ActionButton, ActionForm, SelectField, TextAreaField, TextField, type Option } from "@/components/form";
import type { Ticket } from "@/db/schema";
import { saveTicket, setTicketStatus } from "../actions";
import { CHANNELS, PRIORITIES, TICKET_STATUSES, type TicketStatus } from "../sla";

const priorityOptions = Object.entries(PRIORITIES).map(([value, p]) => ({ value, label: p.label }));
const channelOptions = Object.entries(CHANNELS).map(([value, label]) => ({ value, label }));

export type TicketLookups = { clients: Option[]; projects: Option[]; partners: Option[]; slaHours: Record<string, number> };

export function TicketForm({ ticket, lookups, clientId }: { ticket?: Ticket; lookups: TicketLookups; clientId?: string }) {
  const sla = (p: string) => `${lookups.slaHours[p] ?? "—"} س`;
  return (
    <ActionForm action={saveTicket.bind(null, ticket?.id ?? null)} className="grid gap-4 sm:grid-cols-2">
      <TextField label="الطلب" name="title" defaultValue={ticket?.title} className="sm:col-span-2" placeholder="ما الذي يحتاجه العميل؟" required data-autofocus />
      <SelectField label="العميل" name="clientId" options={lookups.clients} placeholder="— بلا عميل —" defaultValue={ticket?.clientId ?? clientId ?? ""} />
      <SelectField label="المشروع" name="projectId" options={lookups.projects} placeholder="— بلا مشروع —" defaultValue={ticket?.projectId ?? ""} />
      <SelectField
        label="الأولوية"
        name="priority"
        options={priorityOptions.map((o) => ({ ...o, label: `${o.label} (خلال ${sla(o.value)})` }))}
        defaultValue={ticket?.priority ?? "normal"}
        hint="تحدد مهلة الحل. تُعدَّل المهل من الإعدادات."
      />
      <SelectField label="وصل عبر" name="channel" options={channelOptions} defaultValue={ticket?.channel ?? "whatsapp"} />
      <SelectField label="المسؤول" name="assigneeId" options={lookups.partners} placeholder="— لم يُحدد —" defaultValue={ticket?.assigneeId ?? ""} />
      <TextAreaField label="التفاصيل" name="details" defaultValue={ticket?.details} rows={3} className="sm:col-span-2" />
      {ticket && <TextAreaField label="الحل" name="resolution" defaultValue={ticket.resolution} rows={2} className="sm:col-span-2" hint="ما الذي فُعل، ليُرجع إليه إن تكرر الطلب." />}
    </ActionForm>
  );
}

const NEXT: Record<TicketStatus, { to: TicketStatus; label: string }[]> = {
  open: [
    { to: "in_progress", label: "بدء العمل" },
    { to: "resolved", label: "حُلّ" },
  ],
  in_progress: [
    { to: "waiting", label: "بانتظار العميل" },
    { to: "resolved", label: "حُلّ" },
  ],
  waiting: [
    { to: "in_progress", label: "استئناف" },
    { to: "resolved", label: "حُلّ" },
  ],
  resolved: [{ to: "in_progress", label: "إعادة فتح" }],
};

/** أزرار الانتقال المتاحة من الحالة الحالية. */
export function TicketActions({ id, status }: { id: string; status: string }) {
  const options = NEXT[status as TicketStatus] ?? NEXT.open;
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <ActionButton key={o.to} action={setTicketStatus.bind(null, id, o.to)} className={o.to === "resolved" ? "btn btn-secondary btn-sm" : "btn btn-ghost btn-sm"}>
          {o.label}
        </ActionButton>
      ))}
    </div>
  );
}

export const statusMeta = (status: string) => TICKET_STATUSES[status as TicketStatus] ?? TICKET_STATUSES.open;
