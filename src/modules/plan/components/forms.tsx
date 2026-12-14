"use client";

import { useState } from "react";
import { ActionForm, DateField, NumberField, SelectField, TextAreaField, TextField, type Option } from "@/components/form";
import type { Goal } from "@/db/schema";
import { recordInterview, saveGoal, saveHypothesisDecision, setGoalValue } from "../actions";
import { GOAL_METRICS, PHASES, type GoalMetric } from "../goals";

const phaseOptions = Object.entries(PHASES).map(([value, p]) => ({ value, label: `المرحلة ${value}: ${p.title}` }));
const metricOptions = Object.entries(GOAL_METRICS).map(([value, m]) => ({ value, label: m.label }));

export function GoalForm({ goal, phase }: { goal?: Goal; phase?: number }) {
  const [metric, setMetric] = useState<GoalMetric>(goal?.metric ?? "manual");
  const unit = GOAL_METRICS[metric].unit;
  return (
    <ActionForm action={saveGoal.bind(null, goal?.id ?? null)} className="grid gap-4 sm:grid-cols-2">
      <TextField label="الهدف" name="title" defaultValue={goal?.title} className="sm:col-span-2" placeholder="مثال: إيراد 5,000 ريال شهرياً" autoFocus={!goal} required />
      <SelectField label="المرحلة" name="phase" options={phaseOptions} defaultValue={String(goal?.phase ?? phase ?? 1)} className="sm:col-span-2" />
      <SelectField
        label="يُقاس بـ"
        name="metric"
        options={metricOptions}
        value={metric}
        onChange={(e) => setMetric(e.target.value as GoalMetric)}
        hint={metric === "milestone" ? "تعلّمانه منجزاً حين يتم." : metric === "manual" ? "تحدّثان الرقم بأنفسكما." : "يُقرأ من بيانات النظام تلقائياً."}
      />
      {metric !== "milestone" && (
        <NumberField label="المستهدف" name="target" suffix={unit === "money" ? "ر.س" : undefined} defaultValue={goal?.target ?? undefined} required />
      )}
      {metric === "manual" && <NumberField label="الرقم الحالي" name="current" defaultValue={goal?.current ?? 0} />}
      <DateField label="الموعد المستهدف" name="dueDate" defaultValue={goal?.dueDate ?? ""} />
      <TextAreaField label="ملاحظات" name="notes" defaultValue={goal?.notes} rows={2} className="sm:col-span-2" />
    </ActionForm>
  );
}

export function GoalValueForm({ goal }: { goal: Pick<Goal, "id" | "current" | "target"> }) {
  return (
    <ActionForm action={setGoalValue.bind(null, goal.id)} submitLabel="تحديث">
      <NumberField label="الرقم الحالي" name="current" defaultValue={goal.current} hint={goal.target ? `المستهدف ${goal.target}` : undefined} data-autofocus />
    </ActionForm>
  );
}

const YES_NO_SKIP = [
  { value: "", label: "— لم أسأل —" },
  { value: "yes", label: "نعم" },
  { value: "no", label: "لا" },
];

export function InterviewForm({ clients, today }: { clients: Option[]; today: string }) {
  return (
    <ActionForm action={recordInterview} className="grid gap-4 sm:grid-cols-2" submitLabel="سجّل المقابلة">
      <SelectField label="المنشأة" name="clientId" options={clients} placeholder="— منشأة جديدة —" />
      <TextField label="أو اسم منشأة جديدة" name="newClient" placeholder="تُضاف إلى العملاء بمرحلة «تم التواصل»" />
      <DateField label="تاريخ المقابلة" name="date" defaultValue={today} max={today} required />
      <div className="hidden sm:block" />
      <SelectField
        label="هل طريقتهم الحالية تكلفهم وقتاً أو مالاً يمكن تقديره؟"
        name="painConfirmed"
        options={YES_NO_SKIP}
        className="sm:col-span-2"
        hint="«نعم» فقط إن قدّروا التكلفة بأنفسهم، لا إن وافقوا مجاملة."
      />
      <SelectField label="هل يحتاجون فاتورة ضريبية؟" name="needsTaxInvoice" options={YES_NO_SKIP} className="sm:col-span-2" />
      <TextAreaField label="ما الذي قالوه" name="summary" rows={3} className="sm:col-span-2" placeholder="بكلماتهم: كيف يديرون العمل اليوم، وما الذي يكلفهم." />
    </ActionForm>
  );
}

export function DecisionForm({ hypothesisKey, decision }: { hypothesisKey: string; decision: string }) {
  return (
    <ActionForm action={saveHypothesisDecision.bind(null, hypothesisKey)} submitLabel="حفظ القرار">
      <TextAreaField
        label="القرار"
        name="decision"
        defaultValue={decision}
        rows={4}
        placeholder="ماذا نفعل بناءً على النتيجة؟ نكمل، نعدّل الشريحة، نغيّر السعر…"
        data-autofocus
      />
    </ActionForm>
  );
}
