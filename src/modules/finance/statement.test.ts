import { describe, expect, it } from "vitest";
import { cleanBankDescription, detectColumns, guessMethod, matchTransactions, parseAmount, parseCsv, parseStatementDate, toTransactions } from "./statement";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF and a BOM", () => {
    const rows = parseCsv('﻿a,b,c\r\n"x, y","say ""hi""",3\r\n\r\n');
    expect(rows).toEqual([
      ["a", "b", "c"],
      ["x, y", 'say "hi"', "3"],
    ]);
  });

  it("detects semicolon and tab delimiters", () => {
    expect(parseCsv("a;b\n1;2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(parseCsv("a\tb\n1\t2")[1]).toEqual(["1", "2"]);
  });
});

describe("parseStatementDate", () => {
  it.each([
    ["2026-12-03", "2026-12-03"],
    ["03/12/2026", "2026-12-03"],
    ["3-12-26", "2026-12-03"],
    ["12/25/2026", "2026-12-25"],
    ["٠٣/١٢/٢٠٢٦", "2026-12-03"],
    ["03/12/2026 14:22", "2026-12-03"],
    ["3 Dec 2026", "2026-12-03"],
    ["31/02/2026", null],
    ["رصيد افتتاحي", null],
  ])("%s → %s", (raw, iso) => {
    expect(parseStatementDate(raw)).toBe(iso);
  });
});

describe("parseAmount", () => {
  it.each([
    ["1,234.50", 1234.5],
    ["-120.00", -120],
    ["(75.25)", -75.25],
    ["120.00-", -120],
    ["350 DR", -350],
    ["350 CR", 350],
    ["SAR 99", 99],
    ["١٬٢٠٠٫٥٠", 1200.5],
    ["", null],
    ["N/A", null],
  ])("%s → %s", (raw, n) => {
    expect(parseAmount(raw)).toBe(n);
  });
});

const ARABIC_SPLIT = `كشف حساب جاري
رقم الحساب,SA0000000000
التاريخ,البيان,مدين,دائن,الرصيد
01/12/2026,شراء نقاط بيع AWS EMEA *4821,184.12,,10000.00
03/12/2026,حوالة واردة من عيادات لمسة,,4500.00,14315.88
05/12/2026,"شراء FIGMA, INC",56.25,,14259.63
05/12/2026,رسوم خدمة,,,14259.63
`;

describe("detectColumns + toTransactions", () => {
  it("reads Notion-style month-first dates", () => {
    expect(parseStatementDate("December 14, 2026")).toBe("2026-12-14");
    expect(parseStatementDate("Mar 3, 2026 4:15 PM")).toBe("2026-03-03");
  });

  it("finds the header row under bank preamble and reads debit/credit columns", () => {
    const rows = parseCsv(ARABIC_SPLIT);
    const map = detectColumns(rows)!;
    expect(map).toEqual({ headerRow: 2, date: 0, description: 1, amount: null, debit: 2, credit: 3 });
    const txs = toTransactions(rows, map);
    expect(txs).toEqual([
      { line: 3, date: "2026-12-01", description: "شراء نقاط بيع AWS EMEA *4821", amount: 184.12, direction: "out" },
      { line: 4, date: "2026-12-03", description: "حوالة واردة من عيادات لمسة", amount: 4500, direction: "in" },
      { line: 5, date: "2026-12-05", description: "شراء FIGMA, INC", amount: 56.25, direction: "out" },
    ]);
  });

  it("reads a single signed amount column, and can flip the sign", () => {
    const rows = parseCsv("Date,Description,Amount,Balance\n2026-12-02,Uber trip,-32.50,100\n2026-12-04,Client transfer,900,1000");
    const map = detectColumns(rows)!;
    expect(map).toMatchObject({ date: 0, description: 1, amount: 2, debit: null, credit: null });
    expect(toTransactions(rows, map).map((t) => t.direction)).toEqual(["out", "in"]);
    expect(toTransactions(rows, map, { flipSign: true }).map((t) => t.direction)).toEqual(["in", "out"]);
  });

  it("guesses columns from content when there is no header", () => {
    const rows = parseCsv("02/12/2026,STC internet bill,-230\n04/12/2026,Coffee for meeting,-18.5\n06/12/2026,Hetzner cloud,-95");
    expect(detectColumns(rows)).toEqual({ headerRow: -1, date: 0, description: 1, amount: 2, debit: null, credit: null });
  });
});

describe("matchTransactions", () => {
  const txs = [
    { line: 1, date: "2026-12-01", description: "AWS", amount: 184.12, direction: "out" as const },
    { line: 2, date: "2026-12-05", description: "Figma", amount: 56.25, direction: "out" as const },
    { line: 3, date: "2026-12-05", description: "Figma again", amount: 56.25, direction: "out" as const },
    { line: 4, date: "2026-12-03", description: "Client", amount: 4500, direction: "in" as const },
  ];

  it("matches by amount and direction within the tolerance, one record per transaction", () => {
    const existing = [
      { id: "e1", date: "2026-11-30", amount: 184.12, direction: "out" as const, label: "استضافة" },
      { id: "e2", date: "2026-12-06", amount: 56.25, direction: "out" as const, label: "فيقما" },
      { id: "p1", date: "2026-12-03", amount: 4500, direction: "in" as const, label: "دفعة لمسة" },
      { id: "e3", date: "2026-12-20", amount: 4500, direction: "out" as const, label: "بعيد ومعاكس" },
    ];
    const m = matchTransactions(txs, existing);
    expect(m.get(1)?.id).toBe("e1");
    expect(m.get(2)?.id).toBe("e2");
    expect(m.has(3)).toBe(false);
    expect(m.get(4)?.id).toBe("p1");
  });

  it("ignores records outside the date window", () => {
    expect(matchTransactions(txs, [{ id: "x", date: "2026-11-20", amount: 184.12, direction: "out", label: "" }]).size).toBe(0);
  });
});

describe("bank description helpers", () => {
  it("strips card noise and reference numbers", () => {
    expect(cleanBankDescription("POS PURCHASE AWS EMEA *4821 112233")).toBe("AWS EMEA");
    expect(cleanBankDescription("شراء نقاط بيع FIGMA")).toBe("FIGMA");
  });

  it("guesses card vs transfer", () => {
    expect(guessMethod("POS PURCHASE AWS")).toBe("card");
    expect(guessMethod("حوالة صادرة")).toBe("transfer");
  });
});
