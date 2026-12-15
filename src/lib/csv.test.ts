import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "./csv";

describe("csvCell", () => {
  it("quotes commas, quotes and new lines", () => {
    expect(csvCell("Lamp, brass")).toBe('"Lamp, brass"');
    expect(csvCell('5" vase')).toBe('"5"" vase"');
    expect(csvCell("line\nbreak")).toBe('"line\nbreak"');
  });

  it("neutralises text that a spreadsheet would run as a formula", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
  });

  it("leaves numbers and empty values alone", () => {
    expect(csvCell(-3.2)).toBe("-3.2");
    expect(csvCell(null)).toBe("");
  });
});

describe("toCsv", () => {
  it("joins rows with CRLF", () => {
    expect(toCsv(["A", "B"], [["1", 2]])).toBe("A,B\r\n1,2\r\n");
  });
});
