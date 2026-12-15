import type { Metadata } from "next";
import Link from "next/link";
import { History, RotateCcw } from "lucide-react";
import { SelectFilter } from "@/components/filters";
import { ActionButton } from "@/components/form";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { clock, dayLabel, money, riyadhDay } from "@/lib/format";
import { undoDelete } from "@/modules/core/activity-actions";
import { AUDIT_ENTITIES, RESTORABLE_ENTITIES, UNDO_WINDOW_MS, type AuditEntity } from "@/modules/core/audit";
import { ACTIVITY_PAGE, listActivity, listUsers } from "@/modules/core/queries";

export const metadata: Metadata = { title: "سجل النشاط" };

type Search = { entity?: string; user?: string; limit?: string };

const ACTION_TONE = {
  create: "success",
  update: "neutral",
  delete: "danger",
  restore: "info",
  status: "info",
  login: "neutral",
  settings: "warning",
} as const;

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const entity = sp.entity && Object.hasOwn(AUDIT_ENTITIES, sp.entity) ? sp.entity : undefined;
  const limit = Math.min(Number(sp.limit) || ACTIVITY_PAGE, 1000);
  const [{ rows, hasMore }, users] = await Promise.all([listActivity({ entity, userId: sp.user || undefined, limit }), listUsers()]);

  // تجميع حسب اليوم بتوقيت الرياض
  const days: { day: string; items: typeof rows }[] = [];
  for (const row of rows) {
    const day = riyadhDay(row.createdAt);
    const last = days.at(-1);
    if (last?.day === day) last.items.push(row);
    else days.push({ day, items: [row] });
  }
  const now = Date.now();
  const params = new URLSearchParams({
    ...(entity ? { entity } : {}),
    ...(sp.user ? { user: sp.user } : {}),
    limit: String(limit + ACTIVITY_PAGE),
  });

  return (
    <>
      <PageHeader
        title="سجل النشاط"
        description="من فعل ماذا ومتى. الحذف المالي يُستعاد من هنا خلال يوم من حدوثه."
        actions={
          <div className="flex flex-wrap gap-2">
            <SelectFilter
              name="entity"
              label="النوع"
              allLabel="كل الأنواع"
              options={Object.entries(AUDIT_ENTITIES).map(([value, label]) => ({
                value,
                label,
              }))}
            />
            <SelectFilter name="user" label="الشخص" allLabel="كل الأشخاص" options={users.map((u) => ({ value: u.id, label: u.name }))} />
          </div>
        }
      />

      {!rows.length ? (
        <Card>
          <EmptyState icon={<History size={22} />} title="لا أحداث بعد" description="كل إضافة وتعديل وحذف يظهر هنا تلقائياً." />
        </Card>
      ) : (
        <div className="space-y-5">
          {days.map(({ day, items }) => (
            <section key={day} aria-label={dayLabel(day)}>
              <h2 className="eyebrow mb-2 px-1">{dayLabel(day)}</h2>
              <Card flush>
                <div className="divide-y divide-line">
                  {items.map((r) => {
                    const restorable =
                      r.action === "delete" &&
                      r.hasSnapshot &&
                      !r.restoredAt &&
                      RESTORABLE_ENTITIES.includes(r.entity as AuditEntity) &&
                      now - r.createdAt.getTime() < UNDO_WINDOW_MS;
                    return (
                      <div key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3">
                        <span
                          className="flex size-8 shrink-0 items-center justify-center rounded-sm bg-surface-2 text-[13px] font-bold text-ink-strong"
                          aria-hidden
                        >
                          {r.actorName.trim().charAt(0) || "؟"}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm leading-relaxed text-ink">
                            <span className="font-semibold text-ink-strong">{r.actorName}</span> {r.summary}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-3">
                            <time dateTime={r.createdAt.toISOString()}>{clock(r.createdAt)}</time>
                            {r.amount != null && r.amount !== 0 && <span>· {money(r.amount)}</span>}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge tone={ACTION_TONE[r.action as keyof typeof ACTION_TONE] ?? "neutral"}>
                            {AUDIT_ENTITIES[r.entity as AuditEntity] ?? r.entity}
                          </Badge>
                          {r.restoredAt && <Badge tone="info">استُعيد</Badge>}
                          {restorable && (
                            <ActionButton action={undoDelete.bind(null, r.id)} className="btn btn-secondary btn-sm">
                              <RotateCcw size={14} /> استعادة
                            </ActionButton>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            </section>
          ))}
          {hasMore && (
            <div className="flex justify-center">
              <Link href={`/activity?${params}`} className="btn btn-secondary" scroll={false}>
                عرض المزيد
              </Link>
            </div>
          )}
        </div>
      )}
    </>
  );
}
