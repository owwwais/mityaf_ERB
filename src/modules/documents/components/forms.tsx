"use client";

import { useRouter } from "next/navigation";
import { ActionForm, DateField, NumberField, SelectField, TextAreaField, TextField, type Option } from "@/components/form";
import { issueCreditNote, issueManualInvoice, issuePaymentInvoice } from "../actions";

/** بعد الإصدار نفتح المستند ليُطبع أو يُرسل. */
function useOpenDocument() {
  const router = useRouter();
  return (result: { id?: string }) => {
    if (result.id) router.push(`/invoice/${result.id}`);
  };
}

function BuyerFields({ name, vatNumber, address, taxable }: { name?: string | null; vatNumber?: string | null; address?: string | null; taxable: boolean }) {
  return (
    <>
      <TextField label="اسم المشتري" name="buyerName" defaultValue={name ?? ""} placeholder={taxable ? "عميل نقدي" : undefined} className="sm:col-span-2" />
      {taxable && (
        <>
          <TextField
            label="الرقم الضريبي للمشتري"
            name="buyerVatNumber"
            dir="ltr"
            inputMode="numeric"
            defaultValue={vatNumber ?? ""}
            placeholder="3xxxxxxxxxxxxx3"
            hint="إن كان منشأة مسجّلة صدرت له فاتورة ضريبية كاملة، وإلا فمبسطة."
          />
          <TextField label="عنوان المشتري" name="buyerAddress" defaultValue={address ?? ""} hint="مطلوب مع الرقم الضريبي." />
        </>
      )}
    </>
  );
}

export function PaymentInvoiceForm({
  paymentId,
  description,
  buyer,
  taxable,
  breakdown,
}: {
  paymentId: string;
  description: string;
  buyer: { name: string | null; vatNumber: string | null; address: string | null };
  taxable: boolean;
  breakdown: string;
}) {
  const open = useOpenDocument();
  return (
    <ActionForm action={issuePaymentInvoice.bind(null, paymentId)} onSuccess={open} submitLabel="أصدر الفاتورة" className="grid gap-4 sm:grid-cols-2">
      <TextAreaField label="وصف البند" name="description" defaultValue={description} rows={2} className="sm:col-span-2" required />
      <BuyerFields {...buyer} taxable={taxable} />
      <p className="rounded-sm bg-surface-2 px-3 py-2 text-[13px] text-ink-2 sm:col-span-2">{breakdown}</p>
      <p className="text-xs leading-relaxed text-ink-3 sm:col-span-2">الفاتورة لا تُعدَّل ولا تُحذف بعد إصدارها؛ يُصحَّح الخطأ بإشعار دائن يلغيها ثم فاتورة جديدة.</p>
    </ActionForm>
  );
}

export function ManualInvoiceForm({
  clients,
  projects,
  today,
  taxable,
  vatPct,
}: {
  clients: Option[];
  projects: Option[];
  today: string;
  taxable: boolean;
  vatPct: number;
}) {
  const open = useOpenDocument();
  return (
    <ActionForm action={issueManualInvoice} onSuccess={open} submitLabel="أصدر الفاتورة" className="grid gap-4 sm:grid-cols-2">
      <SelectField label="العميل" name="clientId" options={clients} placeholder="— عميل غير مسجّل —" />
      <SelectField label="المشروع" name="projectId" options={projects} placeholder="— بلا مشروع —" hint="يحدد العميل تلقائياً." />
      <TextAreaField label="وصف البند" name="description" rows={2} className="sm:col-span-2" placeholder="تصميم وتطوير متجر إلكتروني — المرحلة الأولى" required />
      <NumberField label="الكمية" name="quantity" defaultValue="1" required />
      <NumberField label={taxable ? "سعر الوحدة قبل الضريبة" : "سعر الوحدة"} name="unitPrice" suffix="ر.س" required hint={taxable ? `تُضاف ضريبة ${vatPct}٪ فوقه.` : undefined} />
      <DateField label="تاريخ التوريد" name="supplyDate" defaultValue={today} max={today} required />
      <div className="max-sm:hidden" />
      <BuyerFields taxable={taxable} />
      <p className="text-xs leading-relaxed text-ink-3 sm:col-span-2">اترك اسم المشتري فارغاً ليُطبع اسم العميل المختار. الفاتورة لا تُعدَّل بعد إصدارها.</p>
    </ActionForm>
  );
}

export function CreditNoteForm({ invoiceId }: { invoiceId: string }) {
  const open = useOpenDocument();
  return (
    <ActionForm action={issueCreditNote.bind(null, invoiceId)} onSuccess={open} submitLabel="أصدر الإشعار الدائن" className="grid gap-4">
      <TextAreaField label="سبب الإلغاء" name="reason" rows={2} placeholder="خطأ في المبلغ، إلغاء الخدمة، استرداد…" required data-autofocus />
      <p className="text-xs leading-relaxed text-ink-3">يصدر إشعار دائن برقم جديد بكامل قيمة الفاتورة، وتبقى الفاتورة الأصلية محفوظة كما صدرت. بعدها يمكن تعديل الدفعة أو إصدار فاتورة صحيحة.</p>
    </ActionForm>
  );
}
