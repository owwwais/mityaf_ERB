import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildXlsx, columnName, crc32, sheetNames } from "./xlsx";

/** يفكّ الملف بقراءة الدليل المركزي، كما يفعل Excel. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const buf = Buffer.from(bytes);
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const files = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    expect(buf.readUInt32LE(p)).toBe(0x02014b50);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = inflateRawSync(buf.subarray(dataStart, dataStart + size));
    expect(crc32(data)).toBe(buf.readUInt32LE(p + 16));
    files.set(name, data.toString("utf8"));
    p += 46 + nameLen;
  }
  return files;
}

describe("xlsx", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("names columns like Excel", () => {
    expect([0, 25, 26, 27, 51, 52, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });

  it("makes sheet names valid and unique", () => {
    expect(sheetNames(["الدفعات", "a/b:c", "x".repeat(40), "الدفعات", ""])).toEqual(["الدفعات", "a b c", "x".repeat(31), "الدفعات 2", "Sheet5"]);
  });

  it("writes typed cells, escapes text and never turns text into a formula", () => {
    const files = unzip(
      buildXlsx([
        { name: "الدفعات", rows: [["المبلغ", "ملاحظة", "مؤكد"], [1150.5, '=HYPERLINK("x") & <b>', true], [null, "سطر\u0001", false]] },
        { name: "فارغة", rows: [["عمود"]] },
      ]),
    );
    expect([...files.keys()]).toEqual([
      "[Content_Types].xml",
      "_rels/.rels",
      "xl/workbook.xml",
      "xl/_rels/workbook.xml.rels",
      "xl/styles.xml",
      "xl/worksheets/sheet1.xml",
      "xl/worksheets/sheet2.xml",
    ]);
    expect(files.get("xl/workbook.xml")).toContain('<sheet name="الدفعات" sheetId="1" r:id="rId1"/>');
    const sheet = files.get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain('<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">المبلغ</t></is></c>');
    expect(sheet).toContain('<c r="A2"><v>1150.5</v></c>');
    expect(sheet).toContain("=HYPERLINK(&quot;x&quot;) &amp; &lt;b&gt;");
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain('<c r="C2" t="b"><v>1</v></c>');
    expect(sheet).toContain('<row r="3"><c r="B3" t="inlineStr"><is><t xml:space="preserve">سطر</t></is></c><c r="C3" t="b"><v>0</v></c></row>');
    expect(sheet).toContain('rightToLeft="1"');
  });
});
