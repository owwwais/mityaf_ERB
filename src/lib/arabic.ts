// مقارنة النص العربي: البحث والمطابقة لا يتأثران بالهمزات والتشكيل والتاء المربوطة.

/** يوحّد الكتابة للمقارنة: بلا تشكيل ولا تطويل، والهمزات والتاء المربوطة والألف المقصورة موحّدة. */
export function normalizeArabic(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u064B-\u0670\u065F\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي");
}

/** نفس التوحيد داخل Postgres عبر translate()، بلا التشكيل. الحرف الزائد في FROM (التطويل) يُحذف. */
export const PG_ARABIC_FROM = "أإآٱىةؤئـ";
export const PG_ARABIC_TO = "اااايهوي";
