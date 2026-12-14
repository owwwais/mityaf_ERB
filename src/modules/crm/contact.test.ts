import { describe, expect, it } from "vitest";
import { telHref, whatsappHref } from "./contact";

describe("whatsappHref", () => {
  it("normalizes Saudi numbers in any format", () => {
    expect(whatsappHref("0501234567")).toBe("https://wa.me/966501234567");
    expect(whatsappHref("+966 50 123 4567")).toBe("https://wa.me/966501234567");
    expect(whatsappHref("00966501234567")).toBe("https://wa.me/966501234567");
    expect(whatsappHref("501234567")).toBe("https://wa.me/966501234567");
    expect(whatsappHref("٠٥٠١٢٣٤٥٦٧")).toBe("https://wa.me/966501234567");
  });

  it("keeps international numbers and rejects junk", () => {
    expect(whatsappHref("+971 50 123 4567")).toBe("https://wa.me/971501234567");
    expect(whatsappHref("123")).toBeNull();
    expect(whatsappHref("")).toBeNull();
  });
});

describe("telHref", () => {
  it("keeps a leading plus", () => {
    expect(telHref("+966 11 234 5678")).toBe("tel:+966112345678");
    expect(telHref("0112345678")).toBe("tel:0112345678");
    expect(telHref("12")).toBeNull();
  });
});
