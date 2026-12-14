import type { Metadata } from "next";
import Link from "next/link";
import { Check, Flag, MessageSquarePlus, Pencil, Plus } from "lucide-react";
import { ActionButton, DeleteButton } from "@/components/form";
import { Modal } from "@/components/modal";
import { Badge, Card, EmptyState, PageHeader, cx } from "@/components/ui";
import { date, money, num, todayISO } from "@/lib/format";
import { deleteGoal, seedPlanGoals, toggleMilestone } from "@/modules/plan/actions";
import { DecisionForm, GoalForm, GoalValueForm, InterviewForm } from "@/modules/plan/components/forms";
import { GOAL_METRICS, type GoalProgress } from "@/modules/plan/goals";
import { HYPOTHESIS_STATUSES, type HypothesisStatus } from "@/modules/plan/hypotheses";
import { planOverview } from "@/modules/plan/queries";

export const metadata: Metadata = { title: "الخطة" };

const WEEKLY_INTERVIEWS = 3;

function amount(value: number, unit: GoalProgress["unit"]) {
  return unit === "money" ? money(value, { digits: 0 }) : num(value);
}

function ProgressBar({ ratio, achieved }: { ratio: number; achieved: boolean }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)}>
      <div
        className="h-full rounded-full transition-[width]"
        style={{ width: `${Math.max(ratio * 100, ratio > 0 ? 3 : 0)}%`, background: achieved ? "var(--status-good)" : "var(--series-1)" }}
      />
    </div>
  );
}

export default async function PlanPage() {
  const d = await planOverview();
  const today = todayISO();
  const clientOptions = d.clients.map((c) => ({ value: c.id, label: c.interviewedAt ? `${c.name} (قوبل ${date(c.interviewedAt)})` : c.name }));
  const counts = new Map<HypothesisStatus, number>();
  for (const h of d.hypotheses) counts.set(h.status, (counts.get(h.status) ?? 0) + 1);

  return (
    <>
      <PageHeader
        title="الخطة"
        description="أهداف المراحل وفرضيات الخطة كما كُتبت في Notion، تُقاس من بيانات النظام بدل أن تُحدَّث يدوياً."
        actions={
          <>
            <Modal
              trigger={<><MessageSquarePlus size={17} /> سجّل مقابلة</>}
              triggerClassName="btn btn-secondary"
              title="مقابلة اكتشاف"
              description="تُسجَّل على المنشأة وتظهر في خطها الزمني، وتغذّي فرضيتي الألم والفاتورة."
              autoOpenParam="interview"
              wide
            >
              <InterviewForm clients={clientOptions} today={today} />
            </Modal>
            <Modal trigger={<><Plus size={17} /> هدف جديد</>} title="هدف جديد" wide>
              <GoalForm phase={d.phase} />
            </Modal>
          </>
        }
      />

      <section aria-labelledby="goals-title" className="mb-8">
        <h2 id="goals-title" className="mb-3 flex items-center gap-2 text-base font-semibold">
          <Flag size={17} className="text-ink-3" aria-hidden /> أهداف المراحل
        </h2>
        {!d.hasGoals ? (
          <Card>
            <EmptyState
              icon={<Flag size={20} />}
              title="لا أهداف بعد"
              description="خطة التوسع في Notion تحدد لكل مرحلة معيار انتقال: 5,000 ريال شهرياً، ثم 5 منتجات وسجل تجاري، ثم إطلاق الشركة. ابدآ منها وعدّلاها."
              action={
                <ActionButton action={seedPlanGoals} className="btn btn-primary">
                  أضف أهداف خطة Notion
                </ActionButton>
              }
            />
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            {d.phases.map((p) => (
              <Card
                key={p.phase}
                className={cx(p.current && "ring-1 ring-[var(--accent)]")}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    المرحلة {p.phase}: {p.title}
                    {p.current && <Badge tone="primary">المرحلة الحالية</Badge>}
                  </span>
                }
                description={`${p.period}${p.goals.length ? ` · تحقق ${p.achieved} من ${p.goals.length}` : ""}`}
              >
                {p.goals.length === 0 ? (
                  <p className="text-sm text-ink-3">لا أهداف لهذه المرحلة.</p>
                ) : (
                  <ul className="space-y-4">
                    {p.goals.map((g) => {
                      const pr = g.progress;
                      return (
                        <li key={g.id}>
                          <div className="mb-1.5 flex items-start gap-2">
                            {g.metric === "milestone" ? (
                              <ActionButton
                                action={toggleMilestone.bind(null, g.id)}
                                className={cx(
                                  "mt-0.5 grid size-5 shrink-0 place-items-center rounded-sm border",
                                  g.done ? "border-transparent bg-[var(--status-good)] text-white" : "border-line-strong hover:border-[var(--accent)]",
                                )}
                                label={g.done ? `إعادة «${g.title}» إلى غير منجز` : `تعليم «${g.title}» كمنجز`}
                              >
                                {g.done ? <Check size={13} strokeWidth={3} /> : <span className="sr-only">لم يتم</span>}
                              </ActionButton>
                            ) : null}
                            <p className={cx("min-w-0 flex-1 text-sm font-medium", pr.achieved && g.metric === "milestone" && "text-ink-2 line-through decoration-ink-3")}>{g.title}</p>
                            <div className="-me-2 -mt-1 flex shrink-0 items-center">
                              {g.metric === "manual" && (
                                <Modal trigger="حدّث" triggerClassName="btn btn-ghost btn-sm" title={`تحديث: ${g.title}`}>
                                  <GoalValueForm goal={g} />
                                </Modal>
                              )}
                              <Modal trigger={<Pencil size={15} />} triggerLabel="تعديل الهدف" triggerClassName="btn btn-ghost btn-icon text-ink-3" title="تعديل الهدف" wide>
                                <GoalForm goal={g} />
                              </Modal>
                              <DeleteButton action={deleteGoal.bind(null, g.id)} confirm={`حذف الهدف «${g.title}»؟`} />
                            </div>
                          </div>
                          {g.metric === "milestone" ? (
                            <p className="text-xs text-ink-3">{g.done ? `أُنجز ${g.doneAt ? date(g.doneAt) : ""}` : g.dueDate ? `الموعد ${date(g.dueDate)}` : "إنجاز يُعلَّم حين يتم"}</p>
                          ) : (
                            <>
                              <ProgressBar ratio={pr.ratio} achieved={pr.achieved} />
                              <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-ink-2">
                                <span>
                                  <span className="font-semibold text-ink">{amount(pr.value, pr.unit)}</span> من {amount(pr.target, pr.unit)}
                                  {pr.achieved && <span className="ms-1.5 text-success">· تحقق</span>}
                                </span>
                                <span className="text-ink-3">
                                  {GOAL_METRICS[g.metric].label}
                                  {g.dueDate && ` · ${date(g.dueDate)}`}
                                </span>
                              </p>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="hypotheses-title">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="hypotheses-title" className="text-base font-semibold">
              فرضيات يجب اختبارها
            </h2>
            <p className="mt-0.5 text-[13px] text-ink-2">
              {(["met", "not_met", "testing", "untested"] as const)
                .filter((s) => counts.get(s))
                .map((s) => `${counts.get(s)} ${HYPOTHESIS_STATUSES[s].label}`)
                .join(" · ")}
            </p>
          </div>
          <p className={cx("text-[13px]", d.interviews.thisWeek >= WEEKLY_INTERVIEWS ? "text-success" : "text-ink-2")}>
            مقابلات هذا الأسبوع: <span className="num font-semibold">{d.interviews.thisWeek}</span> من {WEEKLY_INTERVIEWS}
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {d.hypotheses.map((h) => {
            const status = HYPOTHESIS_STATUSES[h.status];
            return (
              <article key={h.key} id={`h-${h.key}`} className="card flex flex-col p-5">
                <div className="mb-2 flex items-start justify-between gap-3">
                  <h3 className="text-[15px] font-semibold leading-snug">{h.title}</h3>
                  <Badge tone={status.tone}>{status.label}</Badge>
                </div>
                <p className="text-sm font-medium">{h.measure}</p>
                {h.progress && (
                  <div className="mt-2">
                    <ProgressBar ratio={Math.min(h.progress.value / h.progress.target, 1)} achieved={h.status === "met"} />
                    <p className="mt-1 text-xs text-ink-3">
                      {h.progress.label}: {num(h.progress.value)} من {num(h.progress.target)}
                    </p>
                  </div>
                )}
                {h.note && <p className="mt-2 rounded-sm bg-surface-2 px-3 py-2 text-xs leading-relaxed text-ink-2">{h.note}</p>}
                <dl className="mt-3 space-y-1 text-xs leading-relaxed text-ink-2">
                  <div>
                    <dt className="inline font-semibold">معيار النجاح: </dt>
                    <dd className="inline">{h.criterion}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">طريقة الاختبار: </dt>
                    <dd className="inline">{h.test}</dd>
                  </div>
                  {h.status === "untested" && <dd className="text-ink-3">{h.where}</dd>}
                </dl>
                <div className="mt-auto pt-4">
                  <div className="flex items-start justify-between gap-3 border-t border-line pt-3">
                    <div className="min-w-0 text-[13px]">
                      <p className="text-xs font-semibold text-ink-3">القرار</p>
                      {h.decision?.decision ? (
                        <>
                          <p className="mt-0.5 whitespace-pre-line">{h.decision.decision}</p>
                          <p className="mt-1 text-xs text-ink-3">
                            {h.decision.by ?? "—"} · {date(h.decision.updatedAt.toISOString().slice(0, 10))}
                          </p>
                        </>
                      ) : (
                        <p className="mt-0.5 text-ink-3">لم يُكتب قرار بعد.</p>
                      )}
                    </div>
                    <Modal trigger={h.decision?.decision ? "عدّل" : "اكتب القرار"} triggerClassName="btn btn-ghost btn-sm shrink-0" title={h.title}>
                      <p className="mb-4 text-sm text-ink-2">{h.measure}</p>
                      <DecisionForm hypothesisKey={h.key} decision={h.decision?.decision ?? ""} />
                    </Modal>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        <p className="mt-4 text-xs text-ink-3">
          تُقاس الفرضيات من{" "}
          <Link href="/clients" className="underline">
            مقابلات العملاء
          </Link>{" "}
          و
          <Link href="/pricing" className="underline">
            العروض
          </Link>{" "}
          و
          <Link href="/projects" className="underline">
            المشاريع المسلّمة
          </Link>
          . الهامش الفعلي يحسب ساعاتكما بتكلفتها المحمّلة كما في محرك التسعير.
        </p>
      </section>
    </>
  );
}
