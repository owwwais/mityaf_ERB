// نقطة استقبال العملاء المحتملين من نموذج الموقع أو أدوات الأتمتة.
// تعمل فقط إن ضُبط LEADS_WEBHOOK_SECRET، وتتطلب السر في الترويسة (أو ?key= للأدوات التي لا تضبط ترويسات).

import { createHash, timingSafeEqual } from "node:crypto";
import { receiveLead } from "@/modules/crm/lead-intake";
import { flattenPayload, parseLead } from "@/modules/crm/leads";

const MAX_BYTES = 32 * 1024;

function authorized(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? request.headers.get("x-webhook-secret") ?? "";
  const provided = header || new URL(request.url).searchParams.get("key") || "";
  // مقارنة بزمن ثابت على بصمتين بطول واحد.
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(secret).digest();
  return provided.length > 0 && timingSafeEqual(a, b);
}

function secretOrNull(): string | null {
  const s = process.env.LEADS_WEBHOOK_SECRET?.trim();
  return s && s.length >= 16 ? s : null;
}

/** يقرأ الجسم مع قطع القراءة عند الحد، حتى لو غابت Content-Length (جسم مُجزّأ). */
async function readCapped(request: Request): Promise<Uint8Array<ArrayBuffer>> {
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new RangeError("too large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return bytes;
}

async function readBody(request: Request): Promise<unknown> {
  const type = request.headers.get("content-type") ?? "";
  const bytes = await readCapped(request);
  if (type.includes("multipart/form-data")) {
    const form = await new Response(bytes, { headers: { "content-type": type } }).formData();
    // الحقول النصية فقط؛ الملفات المرفقة تُهمل.
    return Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  }
  const text = new TextDecoder().decode(bytes);
  if (type.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(text));
  return text.trim() ? JSON.parse(text) : {};
}

export async function POST(request: Request) {
  const secret = secretOrNull();
  if (!secret) return Response.json({ ok: false, error: "الاستقبال غير مفعّل" }, { status: 404 });
  if (!authorized(request, secret)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return Response.json({ ok: false, error: "too large" }, { status: 413 });

  let payload: unknown;
  try {
    payload = await readBody(request);
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof RangeError ? "too large" : "invalid body" }, { status: e instanceof RangeError ? 413 : 400 });
  }
  const lead = parseLead(flattenPayload(payload));
  if (!lead) return Response.json({ ok: false, error: "name, phone or email is required" }, { status: 422 });
  const { id, duplicate } = await receiveLead(lead);
  return Response.json({ ok: true, id, duplicate }, { status: duplicate ? 200 : 201 });
}

/** فحص الربط من أداة الأتمتة: يؤكد أن السر صحيح دون إنشاء شيء. */
export async function GET(request: Request) {
  const secret = secretOrNull();
  if (!secret) return Response.json({ ok: false, error: "الاستقبال غير مفعّل" }, { status: 404 });
  if (!authorized(request, secret)) return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  return Response.json({ ok: true, ready: true });
}
