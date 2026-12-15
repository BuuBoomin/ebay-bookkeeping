import { describe, expect, it } from "vitest";
import {
  centsToInput,
  formatMoney,
  parseMoneyInput,
  splitEvenly,
  toCents,
} from "./money";

describe("parseMoneyInput", () => {
  it.each([
    ["", 0],
    ["12", 1200],
    ["12.5", 1250],
    ["12.50", 1250],
    [".5", 50],
    ["$12.50", 1250],
    ["A$ 1,234.56", 123456],
    ["£0.99", 99],
    ["  7 ", 700],
  ])("parses %j as %i cents", (input, cents) => {
    expect(parseMoneyInput(input)).toBe(cents);
  });

  it.each(["abc", "12.345", "1.2.3", "12abc", ".", "-"])("rejects %j", (input) => {
    expect(parseMoneyInput(input)).toBeNull();
  });

  it("keeps negatives so the caller can reject them", () => {
    expect(parseMoneyInput("-5")).toBe(-500);
  });
});

describe("toCents", () => {
  it("avoids floating point drift", () => {
    expect(toCents(0.1) + toCents(0.2)).toBe(30);
    expect(toCents(6.6)).toBe(660);
    expect(toCents(19.99)).toBe(1999);
    expect(toCents(null)).toBe(0);
    expect(toCents("12.30")).toBe(1230);
  });
});

describe("splitEvenly", () => {
  it("splits a total so the parts add up exactly", () => {
    expect(splitEvenly(1000, 3)).toEqual([334, 333, 333]);
    expect(splitEvenly(1000, 3).reduce((a, b) => a + b, 0)).toBe(1000);
    expect(splitEvenly(0, 2)).toEqual([0, 0]);
    expect(splitEvenly(500, 0)).toEqual([]);
  });
});

describe("formatting", () => {
  it("formats in the currency's own style", () => {
    expect(formatMoney(123456, "USD")).toBe("$1,234.56");
    expect(formatMoney(123456, "GBP")).toBe("£1,234.56");
    expect(formatMoney(-500, "AUD")).toBe("-$5.00");
  });

  it("turns cents back into input text", () => {
    expect(centsToInput(1250)).toBe("12.50");
    expect(centsToInput(0)).toBe("");
  });
});
