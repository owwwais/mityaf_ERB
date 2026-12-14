// روابط التواصل المباشر من صفحة العميل.

import { toLatinDigits } from "../../lib/validation";

/** رابط واتساب من رقم مكتوب بأي صيغة سعودية أو دولية. null إن لم يكن رقماً صالحاً. */
export function whatsappHref(phone: string): string | null {
  let d = toLatinDigits(phone).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 && d.startsWith("05")) d = `966${d.slice(1)}`;
  else if (d.length === 9 && d.startsWith("5")) d = `966${d}`;
  return d.length >= 10 && d.length <= 15 ? `https://wa.me/${d}` : null;
}

/** رابط اتصال: يبقي + في أوله ويحذف ما عدا الأرقام. */
export function telHref(phone: string): string | null {
  const latin = toLatinDigits(phone).trim();
  const d = latin.replace(/\D/g, "");
  if (d.length < 7) return null;
  return `tel:${latin.startsWith("+") ? "+" : ""}${d}`;
}
