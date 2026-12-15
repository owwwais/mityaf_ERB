// الاتصال بـ Claude. كل ميزات الذكاء الاصطناعي اختيارية: بلا مفتاح يعمل النظام كاملاً دونها.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const AI_MODEL = "claude-opus-5-5";

export function aiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim());
}

let client: Anthropic | undefined;
function getClient(): Anthropic {
  client ??= new Anthropic({ timeout: 120_000, maxRetries: 2 });
  return client;
}

export class AiError extends Error {}

type Content = Anthropic.Beta.Messages.BetaContentBlockParam[];

/**
 * طلب واحد بمخرجات منظّمة يتحقق منها مخطط Zod.
 * إن رفضت مصنّفات الأمان الطلب، يعيده الخادم تلقائياً على النموذج البديل الموصى به (fallbacks: "default").
 */
export async function structured<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  content: Content;
  effort: "low" | "medium" | "high";
}): Promise<z.infer<S>> {
  if (!aiEnabled()) throw new AiError("الذكاء الاصطناعي غير مفعّل: أضيفوا ANTHROPIC_API_KEY في إعدادات الخادم.");
  try {
    const response = await getClient().beta.messages.parse({
      model: AI_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      output_config: { effort: opts.effort, format: betaZodOutputFormat(opts.schema) },
      messages: [{ role: "user", content: opts.content }],
    });
    if (response.stop_reason === "refusal") throw new AiError("اعتذر النموذج عن معالجة هذا الطلب.");
    if (response.stop_reason === "max_tokens") throw new AiError("الرد أطول من المتوقع ولم يكتمل. جرّبوا نصاً أقصر.");
    if (response.parsed_output == null) throw new AiError("تعذّر فهم رد النموذج. حاولوا مرة أخرى.");
    return response.parsed_output as z.infer<S>;
  } catch (error) {
    if (error instanceof AiError) throw error;
    if (error instanceof Anthropic.AuthenticationError) throw new AiError("مفتاح Claude API غير صالح. راجعوا ANTHROPIC_API_KEY.");
    if (error instanceof Anthropic.RateLimitError) throw new AiError("تجاوزنا حد الطلبات مؤقتاً. حاولوا بعد دقيقة.");
    if (error instanceof Anthropic.BadRequestError) throw new AiError(`رفضت الخدمة الطلب: ${error.message}`);
    if (error instanceof Anthropic.APIError) throw new AiError(`خطأ من خدمة Claude (${error.status ?? "اتصال"}). حاولوا مرة أخرى.`);
    throw error;
  }
}
