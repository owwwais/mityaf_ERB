import { z } from "zod";
import { structured } from "./client";

export const receiptSchema = z.object({
  is_receipt: z.boolean().describe("هل الصورة إيصال أو فاتورة شراء فعلاً؟"),
  total: z.number().nullable().describe("المبلغ الإجمالي المدفوع شاملاً الضريبة، بعملة الإيصال"),
  currency: z.string().nullable().describe("رمز العملة ISO مثل SAR أو USD"),
  date: z.string().nullable().describe("تاريخ العملية بصيغة YYYY-MM-DD"),
  vendor: z.string().nullable().describe("اسم المتجر أو المورّد كما يظهر"),
  description: z.string().describe("وصف قصير بالعربية لما اشتُري، أربع كلمات إلى عشر"),
  category: z.string().nullable().describe("اسم الفئة من القائمة المعطاة حرفياً، أو null إن لم تناسب أي فئة"),
  vat: z.number().nullable().describe("مبلغ ضريبة القيمة المضافة إن ظهر"),
  note: z.string().nullable().describe("ملاحظة قصيرة بالعربية إن كان في الإيصال ما يستحق الانتباه، وإلا null"),
});

export type ReceiptExtraction = z.infer<typeof receiptSchema>;

const SYSTEM = `أنت محاسب في شركة تقنية سعودية صغيرة تُسجّل مصروفاتها.
تقرأ صورة إيصال أو فاتورة وتستخرج منها ما يلزم لتسجيل المصروف.
- المبلغ: الإجمالي النهائي المدفوع فعلاً، لا مجموعاً فرعياً.
- إن لم يظهر حقل بوضوح فاجعله null ولا تخمّنه.
- الأرقام قد تكون عربية (٠-٩) أو لاتينية؛ أعدها أرقاماً عادية.
- الفئة: اختر أنسب فئة من القائمة واكتب اسمها كما هو، أو null.`;

export async function extractReceipt(file: { data: string; mediaType: string }, categories: string[]): Promise<ReceiptExtraction> {
  const source =
    file.mediaType === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: file.data } } as const)
      : ({
          type: "image",
          source: { type: "base64", media_type: file.mediaType as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: file.data },
        } as const);
  return structured({
    schema: receiptSchema,
    system: SYSTEM,
    effort: "low",
    content: [source, { type: "text", text: `فئات المصروف المتاحة:\n${categories.map((c) => `- ${c}`).join("\n")}\n\nاستخرج بيانات هذا الإيصال.` }],
  });
}
