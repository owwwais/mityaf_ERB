import { headers } from "next/headers";

/**
 * عنوان النظام العام لبناء روابط تُرسل لأطراف خارجية (رابط العرض للعميل).
 * PUBLIC_APP_URL يحدده صراحةً (مثلاً نطاق خاص)، وإلا يُستنتج من الطلب الحالي.
 */
export async function publicBaseUrl(): Promise<string> {
  const fixed = process.env.PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (fixed) return fixed;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
