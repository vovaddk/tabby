import { describe, expect, it } from "vitest";
import { escapeCell, toCsv } from "@/lib/csv";

describe("csv", () => {
  it("leaves plain cells alone", () => {
    expect(escapeCell("Dinner")).toBe("Dinner");
    expect(escapeCell(12.5)).toBe("12.5");
  });

  it("quotes commas, quotes and newlines", () => {
    expect(escapeCell("Tapas, wine")).toBe('"Tapas, wine"');
    expect(escapeCell('The "good" bar')).toBe('"The ""good"" bar"');
    expect(escapeCell("line1\nline2")).toBe('"line1\nline2"');
    expect(escapeCell("cr\r")).toBe('"cr\r"');
  });

  it("neutralises spreadsheet formulas", () => {
    expect(escapeCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(escapeCell("+1+1")).toBe("'+1+1");
    expect(escapeCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(escapeCell("-2+3")).toBe("'-2+3");
  });

  it("keeps negative numbers as numbers", () => {
    expect(escapeCell("-12.50")).toBe("-12.50");
  });

  it("joins rows with CRLF and ends with a newline", () => {
    expect(
      toCsv([
        ["a", "b"],
        ["1", "x,y"],
      ]),
    ).toBe('a,b\r\n1,"x,y"\r\n');
  });
});
