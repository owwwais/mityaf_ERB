// يملأ حقول نموذج من الكود (قارئ الإيصال، الإدخال السريع) بطريقة تراها React:
// يضبط القيمة عبر المُعِدّ الأصلي ثم يطلق حدث input/change، فتعمل مع الحقول المتحكَّم بها وغيرها.

type Values = Record<string, string | null | undefined>;

function setNative(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

/**
 * القوائم أولاً (مثل العملة) ثم بقية الحقول بعد أن تعيد React رسم ما يتبعها.
 * onlyEmpty: لا يغيّر حقلاً فيه قيمة (عند تعديل سجل قائم).
 */
export async function fillForm(form: HTMLFormElement, values: Values, opts: { onlyEmpty?: boolean } = {}) {
  const find = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
  // القيمة الفارغة لها معنى في القوائم فقط (مثل «خزينة الشركة»)؛ في الحقول النصية تُتجاهل.
  const entries = Object.entries(values).filter(([name, v]) => v != null && (v !== "" || find(name) instanceof HTMLSelectElement)) as [string, string][];
  const apply = (name: string, value: string) => {
    const el = find(name);
    if (!el || (opts.onlyEmpty && el.value)) return;
    if (el instanceof HTMLSelectElement && ![...el.options].some((o) => o.value === value)) return;
    setNative(el, value);
  };
  const selects = entries.filter(([name]) => find(name) instanceof HTMLSelectElement);
  for (const [name, value] of selects) apply(name, value);
  if (selects.length) await new Promise((resolve) => setTimeout(resolve, 30));
  for (const [name, value] of entries) if (!selects.some(([n]) => n === name)) apply(name, value);
}
