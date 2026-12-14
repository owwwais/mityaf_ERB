import { describe, expect, it } from "vitest";
import { flattenPayload, parseLead } from "./leads";

describe("parseLead", () => {
  it("reads English form fields", () => {
    expect(parseLead({ company: "Rukn Cafe", full_name: "Sara", phone: "0551112222", email: "SARA@Rukn.sa ", message: "Need an ordering app", service: "Apps" })).toEqual({
      name: "Rukn Cafe",
      contactName: "Sara",
      phone: "0551112222",
      email: "sara@rukn.sa",
      sector: "",
      interest: "Apps",
      need: "Need an ordering app",
    });
  });

  it("reads Arabic field names and uses the person as the client when no company", () => {
    expect(parseLead({ "الاسم": "خالد", "الجوال": "٠٥٠١٢٣٤٥٦٧", "الرسالة": "أريد موقعاً" })).toMatchObject({ name: "خالد", contactName: "خالد", phone: "٠٥٠١٢٣٤٥٦٧", need: "أريد موقعاً" });
  });

  it("drops invalid emails, caps lengths and ignores non-text values", () => {
    const lead = parseLead({ name: "x".repeat(500), email: "not-an-email", phone: { nested: true } as unknown as string });
    expect(lead?.email).toBe("");
    // «name» في النماذج اسم الشخص، فيُقصّ بحده (120) ثم يصبح اسم العميل.
    expect(lead?.name.length).toBe(120);
    expect(lead?.phone).toBe("");
  });

  it("falls back to contact details and rejects empty submissions", () => {
    expect(parseLead({ email: "a@b.co" })?.name).toBe("a@b.co");
    expect(parseLead({ message: "hello" })).toBeNull();
    expect(parseLead({})).toBeNull();
  });
});

describe("flattenPayload", () => {
  it("reads Tally-style field lists and nested data", () => {
    const tally = { eventType: "FORM_RESPONSE", data: { formName: "تواصل", fields: [{ label: "الاسم", value: "منى" }, { label: "email", value: "m@x.sa" }, { label: "ملف", value: [] }] } };
    expect(parseLead(flattenPayload(tally))).toMatchObject({ name: "منى", email: "m@x.sa" });
  });

  it("keeps top-level fields over nested ones", () => {
    expect(flattenPayload({ name: "أعلى", data: { name: "داخلي", phone: "0500000000" } })).toMatchObject({ name: "أعلى", phone: "0500000000" });
  });
});
