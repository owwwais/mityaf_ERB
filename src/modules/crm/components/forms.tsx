import { ActionForm, DateField, NumberField, SelectField, TextAreaField, TextField, type Option } from "@/components/form";
import type { Client } from "@/db/schema";
import { todayISO } from "@/lib/format";
import { logClientActivity, saveClient } from "../actions";
import { ACTIVITY_KINDS, SOURCES, STAGES } from "../constants";

const stageOptions = Object.entries(STAGES).map(([value, s]) => ({ value, label: s.label }));
const sourceOptions = Object.entries(SOURCES).map(([value, label]) => ({ value, label }));
const kindOptions = Object.entries(ACTIVITY_KINDS).map(([value, label]) => ({ value, label }));
const YES_NO = [
  { value: "", label: "— لم يُسأل —" },
  { value: "yes", label: "نعم" },
  { value: "no", label: "لا" },
];
const yesNo = (v: boolean | null | undefined) => (v == null ? "" : v ? "yes" : "no");

export function ClientForm({ client, owners = [] }: { client?: Client; owners?: Option[] }) {
  return (
    <ActionForm action={saveClient.bind(null, client?.id ?? null)} className="grid gap-4 sm:grid-cols-2">
      <TextField label="العميل / الجهة" name="name" defaultValue={client?.name} className="sm:col-span-2" autoFocus={!client} required />
      <SelectField label="مرحلة البيع" name="stage" options={stageOptions} defaultValue={client?.stage ?? "new"} />
      <SelectField label="المصدر" name="source" options={sourceOptions} defaultValue={client?.source ?? "direct"} />
      <TextField label="اسم جهة الاتصال" name="contactName" defaultValue={client?.contactName} />
      <TextField label="القطاع" name="sector" defaultValue={client?.sector} placeholder="عقار، مطاعم، استشارات…" />
      <TextField label="الهاتف" name="phone" type="tel" dir="ltr" defaultValue={client?.phone} />
      <TextField label="البريد" name="email" type="email" dir="ltr" defaultValue={client?.email} />
      <TextField label="المنتج أو الخدمة المهتم بها" name="interest" defaultValue={client?.interest} />
      <NumberField label="القيمة المتوقعة" name="expectedValue" suffix="ر.س" defaultValue={client?.expectedValue || undefined} />
      <TextAreaField
        label="الاحتياج / المشكلة"
        name="need"
        defaultValue={client?.need}
        rows={2}
        className="sm:col-span-2"
        hint="ما أكّده العميل بنفسه، لا ما نفترضه."
      />
      <TextField label="الخطوة التالية" name="nextStep" defaultValue={client?.nextStep} />
      <DateField label="موعد المتابعة" name="followUpDate" defaultValue={client?.followUpDate ?? ""} />
      {owners.length > 0 && <SelectField label="المسؤول عن المتابعة" name="ownerId" options={owners} placeholder="— بلا مسؤول —" defaultValue={client?.ownerId ?? ""} />}
      <TextAreaField label="ملاحظات" name="notes" defaultValue={client?.notes} rows={2} className="sm:col-span-2" />
      <p className="border-t border-line pt-4 text-sm font-semibold sm:col-span-2">
        مقابلة الاكتشاف <span className="font-normal text-ink-3">· تغذّي لوحة الفرضيات في «الخطة»</span>
      </p>
      <DateField label="تاريخ المقابلة" name="interviewedAt" defaultValue={client?.interviewedAt ?? ""} max={todayISO()} />
      <SelectField label="هل طريقته الحالية تكلفه وقتاً أو مالاً؟" name="painConfirmed" options={YES_NO} defaultValue={yesNo(client?.painConfirmed)} />
      <SelectField label="هل يحتاج فاتورة ضريبية؟" name="needsTaxInvoice" options={YES_NO} defaultValue={yesNo(client?.needsTaxInvoice)} />
      <p className="border-t border-line pt-4 text-sm font-semibold sm:col-span-2">
        بيانات الفوترة <span className="font-normal text-ink-3">· تُطبع في خانة المشتري في فواتيره</span>
      </p>
      <TextField label="الرقم الضريبي" name="vatNumber" dir="ltr" inputMode="numeric" defaultValue={client?.vatNumber} placeholder="3xxxxxxxxxxxxx3" hint="للمنشآت المسجّلة: تصدر لها فاتورة ضريبية كاملة بدل المبسطة." />
      <TextField label="العنوان" name="address" defaultValue={client?.address} placeholder="المدينة، الحي، الشارع" />
    </ActionForm>
  );
}

/** تسجيل تواصل، ومعه تحديث المرحلة والخطوة التالية لأن هذا ما يتغير عادة بعد كل مكالمة. */
export function ActivityForm({ client }: { client: Pick<Client, "id" | "stage" | "nextStep" | "followUpDate"> }) {
  return (
    <ActionForm action={logClientActivity.bind(null, client.id)} className="grid gap-4 sm:grid-cols-2" submitLabel="تسجيل">
      <SelectField label="نوع التواصل" name="kind" options={kindOptions} defaultValue="call" />
      <DateField label="التاريخ" name="date" defaultValue={todayISO()} max={todayISO()} required />
      <TextAreaField label="ما الذي حدث" name="summary" rows={3} className="sm:col-span-2" placeholder="ما قاله العميل، وما اتفقنا عليه." required data-autofocus />
      <p className="eyebrow pt-1 sm:col-span-2">بعد هذا التواصل</p>
      <SelectField label="المرحلة" name="stage" options={stageOptions} defaultValue={client.stage} />
      <DateField label="موعد المتابعة" name="followUpDate" defaultValue={client.followUpDate ?? ""} />
      <TextField label="الخطوة التالية" name="nextStep" defaultValue={client.nextStep} className="sm:col-span-2" />
    </ActionForm>
  );
}
