import { describe, expect, it } from "vitest";
import { ITEMS, countOf } from "./format";

const plain = (s: string) => s.replace(/[⁦-⁩]/g, "");

describe("countOf", () => {
  it("follows Arabic number agreement", () => {
    expect(plain(countOf(1, ITEMS))).toBe("بند واحد");
    expect(plain(countOf(2, ITEMS))).toBe("بندان");
    expect(plain(countOf(3, ITEMS))).toBe("3 بنود");
    expect(plain(countOf(10, ITEMS))).toBe("10 بنود");
    expect(plain(countOf(11, ITEMS))).toBe("11 بنداً");
    expect(plain(countOf(99, ITEMS))).toBe("99 بنداً");
    expect(plain(countOf(100, ITEMS))).toBe("100 بند");
    expect(plain(countOf(103, ITEMS))).toBe("103 بنود");
  });
});
