import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/actions/state";

describe("safeNext", () => {
  it("keeps same-site paths with query and hash", () => {
    expect(safeNext("/groups/abc?tab=log#top")).toBe("/groups/abc?tab=log#top");
  });

  it.each([
    null,
    "",
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "\\/evil.com",
    "javascript:alert(1)",
  ])("falls back for %j", (value) => {
    expect(safeNext(value)).toBe("/dashboard");
  });
});
