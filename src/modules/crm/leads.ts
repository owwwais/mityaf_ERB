// طلب عميل محتمل يصل من نموذج الموقع أو أداة أتمتة (Zapier, Make, n8n…).
// منطق صافٍ: يقرأ أسماء الحقول الشائعة بالعربية والإنجليزية، مختبر في leads.test.ts.

export type Lead = {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  sector: string;
  interest: string;
  need: string;
};

const ALIASES: Record<keyof Lead, string[]> = {
  name: ["company", "company_name", "organization", "business", "client", "الجهة", "المنشأة", "الشركة", "العميل"],
  contactName: ["contactName", "contact_name", "contact", "full_name", "fullName", "name", "your-name", "الاسم", "اسمك"],
  phone: ["phone", "mobile", "tel", "whatsapp", "phone_number", "your-phone", "الجوال", "الهاتف", "رقم الجوال"],
  email: ["email", "e-mail", "your-email", "البريد", "البريد الإلكتروني"],
  sector: ["sector", "industry", "القطاع", "المجال"],
  interest: ["interest", "service", "product", "subject", "المنتج", "الخدمة", "الموضوع"],
  need: ["message", "need", "details", "notes", "description", "your-message", "الرسالة", "الاحتياج", "التفاصيل"],
};

const LIMITS: Record<keyof Lead, number> = { name: 160, contactName: 120, phone: 40, email: 160, sector: 120, interest: 200, need: 2000 };

const norm = (k: string) => k.trim().toLowerCase().replace(/[\s_-]+/g, "");

/** يقرأ الطلب من كائن مسطّح (JSON أو نموذج). null إن لم يكن فيه اسم ولا وسيلة تواصل. */
export function parseLead(input: Record<string, unknown>): Lead | null {
  const byKey = new Map<string, string>();
  for (const [k, v] of Object.entries(input ?? {})) {
    if (typeof v === "string" || typeof v === "number") byKey.set(norm(k), String(v).trim());
  }
  const pick = (field: keyof Lead) => {
    for (const alias of ALIASES[field]) {
      const v = byKey.get(norm(alias));
      if (v) return v.slice(0, LIMITS[field]);
    }
    return "";
  };
  const lead: Lead = {
    name: pick("name"),
    contactName: pick("contactName"),
    phone: pick("phone"),
    email: pick("email").toLowerCase(),
    sector: pick("sector"),
    interest: pick("interest"),
    need: pick("need"),
  };
  if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) lead.email = "";
  // الأفراد بلا جهة: يصبح اسم الشخص اسم العميل.
  if (!lead.name) lead.name = lead.contactName;
  if (!lead.name && !lead.phone && !lead.email) return null;
  if (!lead.name) lead.name = lead.email || lead.phone;
  return lead;
}

/**
 * يسطّح ما ترسله أدوات النماذج: كائن متداخل بمستوى واحد ({ data: {...} })،
 * أو قائمة حقول بأسمائها ({ fields: [{ label, value }] } كما في Tally).
 */
export function flattenPayload(input: unknown, depth = 0): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!input || typeof input !== "object" || depth > 2) return out;
  if (Array.isArray(input)) {
    for (const item of input) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const rec = item as Record<string, unknown>;
        const k = rec.label ?? rec.key ?? rec.name ?? rec.title;
        const v = rec.value ?? rec.answer;
        if (typeof k === "string" && (typeof v === "string" || typeof v === "number")) out[k] = v;
      }
    }
    return out;
  }
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof v === "string" || typeof v === "number") out[k] = v;
    else if (v && typeof v === "object") Object.assign(out, flattenPayload(v, depth + 1), { ...out });
  }
  return out;
}
