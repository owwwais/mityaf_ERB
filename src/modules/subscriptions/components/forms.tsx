import { ActionForm, DateField, NumberField, SelectField, TextAreaField, TextField, type Option } from "@/components/form";
import { METHODS, TREASURY_LABEL, toOptions } from "../../finance/constants";
import { recordRenewal, saveSubscription } from "../actions";
import { SUBSCRIPTION_STATUSES, SUB_CYCLES } from "../constants";

type SubscriptionValues = {
  id: string;
  clientId: string | null;
  serviceId: string | null;
  projectId: string | null;
  plan: string;
  amount: number;
  cycle: string;
  status: string;
  startDate: string;
  endedAt: string | null;
  notes: string;
};

const statusOptions = Object.entries(SUBSCRIPTION_STATUSES).map(([value, s]) => ({ value, label: s.label }));

export function SubscriptionForm({
  subscription,
  clients,
  products,
  projects,
  today,
}: {
  subscription?: SubscriptionValues;
  clients: Option[];
  products: Option[];
  projects: Option[];
  today: string;
}) {
  return (
    <ActionForm action={saveSubscription.bind(null, subscription?.id ?? null)} className="grid gap-4 sm:grid-cols-2">
      <SelectField label="العميل" name="clientId" options={clients} placeholder="— اختر —" defaultValue={subscription?.clientId ?? ""} />
      <SelectField label="المنصة أو الباقة" name="serviceId" options={products} placeholder="— بلا منتج —" defaultValue={subscription?.serviceId ?? ""} />
      <TextField label="اسم الباقة" name="plan" defaultValue={subscription?.plan} placeholder="مثال: الأساسية، الاحترافية" />
      <SelectField label="الحالة" name="status" options={statusOptions} defaultValue={subscription?.status ?? "active"} />
      <NumberField label="السعر لكل دورة" name="amount" suffix="ر.س" defaultValue={subscription?.amount} required />
      <SelectField label="الدورة" name="cycle" options={toOptions(SUB_CYCLES)} defaultValue={subscription?.cycle ?? "monthly"} />
      <DateField
        label="أول موعد فوترة"
        name="startDate"
        defaultValue={subscription?.startDate ?? today}
        hint="لفترة تجريبية: ضع تاريخ نهايتها واختر الحالة «تجربة»."
        required
      />
      <SelectField
        label="مرتبط بمشروع"
        name="projectId"
        options={projects}
        placeholder="— لا —"
        defaultValue={subscription?.projectId ?? ""}
        hint="لباقة الشريك التقني: دفعاته تُوزَّع كإيراد المشروع."
      />
      <TextAreaField label="ملاحظات" name="notes" defaultValue={subscription?.notes} rows={2} className="sm:col-span-2" />
    </ActionForm>
  );
}

export function RenewalForm({
  subscriptionId,
  amount,
  partners,
  myPartnerId,
  today,
}: {
  subscriptionId: string;
  amount: number;
  partners: Option[];
  myPartnerId: string | null;
  today: string;
}) {
  return (
    <ActionForm action={recordRenewal.bind(null, subscriptionId)} submitLabel="تسجيل الدفعة" className="grid gap-4 sm:grid-cols-2">
      <NumberField label="المبلغ المستلم" name="amount" suffix="ر.س" defaultValue={amount} autoFocus required hint="دفعة جزئية تبقى رصيداً للفترة التالية." />
      <DateField label="تاريخ الاستلام" name="date" defaultValue={today} max={today} required />
      <SelectField label="استلمها" name="receivedBy" options={partners} placeholder={TREASURY_LABEL} defaultValue={myPartnerId ?? ""} />
      <SelectField label="طريقة الدفع" name="method" options={toOptions(METHODS)} defaultValue="transfer" />
      <TextField label="ملاحظات" name="notes" className="sm:col-span-2" />
    </ActionForm>
  );
}
