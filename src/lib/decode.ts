/** ملفات CSV من البنوك وExcel العربي تأتي UTF-8 أو Windows-1256؛ نجرب الأول ثم الثاني. */
export function decodeText(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1256").decode(buffer);
  }
}
