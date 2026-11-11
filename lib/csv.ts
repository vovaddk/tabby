/** RFC 4180 CSV writer. Pure: no framework, no I/O. */

export type Cell = string | number;

const NUMERIC = /^-?\d+(\.\d+)?$/;
// Spreadsheet apps execute cells starting with these as formulas.
const FORMULA_START = /^[=+\-@\t\r]/;

export function escapeCell(value: Cell): string {
  let s = String(value);
  if (FORMULA_START.test(s) && !NUMERIC.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: readonly (readonly Cell[])[]): string {
  return rows.map((row) => row.map(escapeCell).join(",")).join("\r\n") + "\r\n";
}
