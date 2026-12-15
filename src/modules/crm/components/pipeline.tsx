"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { CalendarClock, GripVertical } from "lucide-react";
import { useToast } from "@/components/feedback";
import { cx } from "@/components/ui";
import { dateShort, money } from "@/lib/format";
import { setClientStage } from "../actions";
import { STAGES, STAGE_KEYS, type Stage } from "../constants";

export type PipelineCard = {
  id: string;
  name: string;
  stage: string;
  contactName: string;
  expectedValue: number;
  nextStep: string;
  followUpDate: string | null;
  ownerName: string | null;
};

const CLOSED_SHOWN = 6;
const toneBar: Record<string, string> = {
  neutral: "bg-ink-3/40",
  info: "bg-info",
  warning: "bg-warning",
  primary: "bg-accent",
  success: "bg-success",
  danger: "bg-danger",
};

/**
 * مسار المبيعات كأعمدة: اسحب البطاقة إلى مرحلة أخرى، أو اختر المرحلة من قائمتها (للجوال ولوحة المفاتيح).
 * الحفظ متفائل: تنتقل البطاقة فوراً، وتعود مكانها إن فشل الحفظ.
 */
export function PipelineBoard({ clients, today }: { clients: PipelineCard[]; today: string }) {
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [cards, moveCard] = useOptimistic(clients, (state, move: { id: string; stage: Stage }) => state.map((c) => (c.id === move.id ? { ...c, stage: move.stage } : c)));
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [showAll, setShowAll] = useState<Set<Stage>>(new Set());

  const move = (id: string, stage: Stage) => {
    const card = cards.find((c) => c.id === id);
    if (!card || card.stage === stage) return;
    startTransition(async () => {
      moveCard({ id, stage });
      const res = await setClientStage(id, stage).catch(() => ({ ok: false as const, message: "تعذّر الحفظ. تحقق من الاتصال." }));
      if (res.ok) toast(`«${card.name}» ← ${STAGES[stage].label}`);
      else toast(res.message ?? "تعذّر نقل العميل.", { tone: "error" });
    });
  };

  return (
    <div className="relative -mx-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0" role="region" aria-label="مسار المبيعات" tabIndex={0}>
      <ol className="flex min-w-max gap-3">
        {STAGE_KEYS.map((stage) => {
          const meta = STAGES[stage];
          const list = cards.filter((c) => c.stage === stage);
          const total = list.reduce((s, c) => s + c.expectedValue, 0);
          const collapsed = !meta.open && !showAll.has(stage) && list.length > CLOSED_SHOWN;
          const shown = collapsed ? list.slice(0, CLOSED_SHOWN) : list;
          return (
            <li
              key={stage}
              className={cx(
                "flex w-64 shrink-0 flex-col rounded-md border bg-surface-2/50 transition-colors",
                over === stage ? "border-accent bg-primary-soft" : "border-line",
                !meta.open && "w-56",
              )}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (over !== stage) setOver(stage);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((s) => (s === stage ? null : s));
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/plain") || dragging;
                setOver(null);
                setDragging(null);
                if (id) move(id, stage);
              }}
            >
              <div className="flex items-center gap-2 px-3 pt-3 pb-2">
                <span className={cx("size-2 shrink-0 rounded-full", toneBar[meta.tone])} aria-hidden />
                <h3 className="text-sm font-semibold text-ink-strong">{meta.label}</h3>
                <span className="text-xs text-ink-3">{list.length}</span>
                {total > 0 && <span className="ms-auto text-xs font-medium text-ink-2">{money(total, { digits: 0 })}</span>}
              </div>
              <ul className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2">
                {shown.map((c) => {
                  const overdue = meta.open && c.followUpDate != null && c.followUpDate <= today;
                  return (
                    <li
                      key={c.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", c.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDragging(c.id);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                      data-client={c.id}
                      className={cx(
                        "group rounded-sm border border-line bg-surface p-3 shadow-sm transition-opacity",
                        "cursor-grab active:cursor-grabbing",
                        dragging === c.id && "opacity-40",
                      )}
                    >
                      <div className="flex items-start gap-1.5">
                        <Link href={`/clients/${c.id}`} className="min-w-0 flex-1 text-[14px] leading-snug font-semibold text-ink-strong hover:underline" draggable={false}>
                          {c.name}
                        </Link>
                        <GripVertical size={15} className="mt-0.5 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                      </div>
                      {(c.contactName || c.ownerName) && (
                        <p className="mt-0.5 truncate text-xs text-ink-3">{[c.contactName, c.ownerName && `المسؤول: ${c.ownerName}`].filter(Boolean).join(" · ")}</p>
                      )}
                      {meta.open && c.nextStep && <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-ink-2">{c.nextStep}</p>}
                      <div className="mt-2 flex items-center gap-2 text-xs">
                        {c.expectedValue > 0 && <span className="font-medium text-ink">{money(c.expectedValue, { digits: 0 })}</span>}
                        {meta.open && c.followUpDate && (
                          <span className={cx("inline-flex items-center gap-1", overdue ? "font-semibold text-warning" : "text-ink-3")}>
                            <CalendarClock size={12} aria-hidden /> {dateShort(c.followUpDate)}
                          </span>
                        )}
                        <label className="ms-auto">
                          <span className="sr-only">نقل «{c.name}» إلى مرحلة</span>
                          <select
                            value={c.stage}
                            onChange={(e) => move(c.id, e.target.value as Stage)}
                            className="h-7 max-w-24 cursor-pointer rounded-[5px] border border-line bg-surface ps-1.5 pe-1 text-[11.5px] text-ink-2 hover:border-line-strong"
                          >
                            {STAGE_KEYS.map((s) => (
                              <option key={s} value={s}>
                                {STAGES[s].label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </li>
                  );
                })}
                {collapsed && (
                  <li>
                    <button type="button" className="btn btn-ghost btn-sm w-full" onClick={() => setShowAll((s) => new Set(s).add(stage))}>
                      عرض {list.length - CLOSED_SHOWN} أخرى
                    </button>
                  </li>
                )}
                {list.length === 0 && <li className="flex flex-1 items-center justify-center rounded-sm border border-dashed border-line p-3 text-xs text-ink-3">اسحب عميلاً إلى هنا</li>}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
