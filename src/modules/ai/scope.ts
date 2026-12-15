import { z } from "zod";
import { structured } from "./client";

export const scopeSchema = z.object({
  title: z.string().describe("عنوان قصير للعرض"),
  problem: z.string().describe("المشكلة كما أكدها العميل بكلامه، في جملة أو جملتين"),
  assumptions: z.array(z.string()).describe("ما نفترضه نحن ولم يقله العميل صراحة"),
  items: z
    .array(
      z.object({
        title: z.string().describe("بند عمل محدد"),
        hours: z.number().describe("تقدير أولي لساعات البند"),
        acceptance: z.string().describe("معيار قبول قابل للتحقق: كيف يعرف العميل أن البند انتهى"),
      }),
    )
    .describe("بنود العمل الأساسية فقط، من 2 إلى 10"),
  deferred: z.array(z.string()).describe("ما طلبه العميل ويمكن تأجيله لمرحلة لاحقة"),
  included: z.array(z.string()).describe("ما يشمله العرض، بلغة العميل"),
  excluded: z.array(z.string()).describe("ما لا يشمله العرض صراحة، لمنع توسع النطاق"),
  questions: z.array(z.string()).describe("أسئلة يجب أن يجيبها العميل قبل اعتماد السعر"),
  clarity: z.enum(["clear", "medium", "vague"]).describe("وضوح النطاق إجمالاً"),
});

export type ScopeAnalysis = z.infer<typeof scopeSchema>;

const SYSTEM = `أنت محلل احتياجات ونطاق عمل في مطياف، شركة تقنية سعودية صغيرة تبني الأنظمة والمنصات للمنشآت الصغيرة والمتوسطة، ولها منصات جاهزة تخصّصها.
تستلم ملاحظات جلسة تشخيص مع عميل (أو تفريغاً لها) وتحوّلها إلى نطاق يمكن تسعيره.
قواعدك:
- افصل ما أكده العميل عن افتراضاتنا.
- البنود محددة وقابلة للتسليم، ولكل بند معيار قبول يمكن التحقق منه.
- الساعات تقدير أولي واقعي لفريق من شخصين خبيرين، يراجعه الشريكان. لا تضخّم ولا تقلّل.
- إن بُني الحل على منصة جاهزة من منصاتنا فقدّر ساعات التخصيص لا البناء من الصفر.
- ما يمكن تأجيله لا يدخل في البنود.
- غير المشمول يُكتب صراحة لمنع التعديلات التي تتوسع دون اتفاق.
- اكتب بالعربية الواضحة المباشرة.`;

export async function analyzeScope(notes: string, context: { services: string[]; serviceName: string | null }): Promise<ScopeAnalysis> {
  const ctx = [
    `منصاتنا وخدماتنا:\n${context.services.map((s) => `- ${s}`).join("\n")}`,
    context.serviceName ? `الخدمة المختارة لهذا العرض: ${context.serviceName}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  return structured({
    schema: scopeSchema,
    system: SYSTEM,
    effort: "medium",
    content: [{ type: "text", text: `${ctx}\n\n<ملاحظات_الجلسة>\n${notes}\n</ملاحظات_الجلسة>\n\nحوّل هذه الملاحظات إلى نطاق قابل للتسعير.` }],
  });
}
