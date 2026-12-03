import { describe, it, expect, vi } from "vitest";

// These are pure helpers — keep the test independent of a generated
// Prisma client / database connection.
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
import { matchesUnitFolder, apiArgHeader, isWithinBasePath, buildLeaseFolderName } from "./dropbox";

describe("matchesUnitFolder", () => {
  it("matches when the unit number leads the folder name", () => {
    expect(matchesUnitFolder("3220B Taylor", "3220B")).toBe(true);
  });

  it("matches when the unit number appears after a list prefix", () => {
    expect(matchesUnitFolder("1. 810 14 ST SE - Pen Lake Ventures Inc", "810")).toBe(true);
  });

  it("does not match a different unit whose number is a substring (e.g. 802 vs 802R)", () => {
    expect(matchesUnitFolder("802R 14 ST SE - Pen Lake Ventures Inc", "802")).toBe(false);
    expect(matchesUnitFolder("802 14 ST SE - Pen Lake Ventures Inc", "802R")).toBe(false);
  });

  it("is case-insensitive", () => {
    expect(matchesUnitFolder("3220b taylor", "3220B")).toBe(true);
  });

  it("does not match an unrelated folder", () => {
    expect(matchesUnitFolder("Past tenants", "810")).toBe(false);
  });

  it("escapes regex special characters in the unit number instead of treating them as patterns", () => {
    // A unit number like "1.5" shouldn't let the "." match literally any
    // character — only an actual "." should count as a match.
    expect(matchesUnitFolder("Unit 1.5 - Suite", "1.5")).toBe(true);
    expect(matchesUnitFolder("Unit 1X5 - Suite", "1.5")).toBe(false);
  });

  it("tolerates an ordinal suffix on the street number that the folder name doesn't have", () => {
    // Real case: the unit's own address was typed as "2240 37th ST SW",
    // but the actual Dropbox folder (named in the plain postal style) is
    // "2240 37 ST SW" — no "th". Without stripping it, this unit would
    // never match its own folder at all.
    expect(matchesUnitFolder("1. 2240 37 ST SW - Pedro Santos", "2240 37th ST SW")).toBe(true);
  });

  it("does not match a suited unit to its un-suited sibling's folder", () => {
    expect(matchesUnitFolder("1. 2240 37 ST SW - Pedro Santos", "2240B 37th ST SW")).toBe(false);
  });

  it("does not match a house number to a different street in the same project", () => {
    // "2240" exists on both "37 ST SW" (unsuited) and, coincidentally,
    // "2240B" exists on "23 AVE SW" in the same project — a unit genuinely
    // addressed as "2240B 37th ST SW" must not match either of those,
    // since neither is actually it.
    expect(matchesUnitFolder("2. 2240B 23 AVE SW - Dylan Jackson", "2240B 37th ST SW")).toBe(false);
  });

  it("matches the full street name and suite letter together", () => {
    expect(
      matchesUnitFolder("8. 3760B 23 AVE SW - David Okemakinde, Rachel Yee", "3760B 23 AVE SW"),
    ).toBe(true);
  });
});

describe("apiArgHeader", () => {
  it("escapes a character outside the Latin-1 header range instead of leaving it raw", () => {
    // Real case: a generated filename like "(TEST — not binding) Signed
    // lease — {id}.pdf" crashed the fetch call outright when this went
    // through plain JSON.stringify(), since HTTP header values can only
    // hold bytes 0-255 and an em dash (U+2014 = 8212) is nowhere close.
    const header = apiArgHeader({ path: "/Signed lease — abc123.pdf" });
    expect(header).not.toContain("—");
    expect(header).toContain("\\u2014");
    // Still valid JSON carrying the real character once parsed back.
    expect(JSON.parse(header).path).toBe("/Signed lease — abc123.pdf");
  });

  it("leaves plain ASCII untouched", () => {
    expect(apiArgHeader({ path: "/Signed lease - abc123.pdf", mode: "add" })).toBe(
      '{"path":"/Signed lease - abc123.pdf","mode":"add"}',
    );
  });
});

describe("isWithinBasePath", () => {
  it("accepts a folder inside the base path, ignoring case", () => {
    expect(isWithinBasePath("/pen lake ventures/leases/6. killarney27/6. 2746b 23 ave sw - brendan bodner", "/Pen Lake Ventures/Leases")).toBe(true);
  });

  it("rejects the base path itself and anything outside it", () => {
    expect(isWithinBasePath("/Pen Lake Ventures/Leases", "/Pen Lake Ventures/Leases/")).toBe(false);
    expect(isWithinBasePath("/Personal/Taxes", "/Pen Lake Ventures/Leases")).toBe(false);
    expect(isWithinBasePath("/Pen Lake Ventures/Leases-old/x", "/Pen Lake Ventures/Leases")).toBe(false);
  });
});

describe("buildLeaseFolderName", () => {
  it("carries the outgoing tenant's list number over and uses staff's dash format", () => {
    expect(
      buildLeaseFolderName({
        unitNumber: "2746B 23 AVE SW",
        tenantNames: ["Brendan Bodner"],
        priorFolderNames: ["6. 2746B 23 AVE SW - Lauren Monroe"],
      }),
    ).toBe("6. 2746B 23 AVE SW - Brendan Bodner");
  });

  it("joins multiple tenants with a comma", () => {
    expect(
      buildLeaseFolderName({
        unitNumber: "2742 23 AVE SW",
        tenantNames: ["Tino Mainzer", "Theresia Laske"],
        priorFolderNames: ["1. 2742 23 AVE SW - Someone Else"],
      }),
    ).toBe("1. 2742 23 AVE SW - Tino Mainzer, Theresia Laske");
  });

  it("leaves the number off when there's no prior folder to take it from", () => {
    expect(
      buildLeaseFolderName({ unitNumber: "2748B 23 AVE SW", tenantNames: ["A B"], priorFolderNames: [] }),
    ).toBe("2748B 23 AVE SW - A B");
  });

  it("leaves the number off when prior folders disagree, or have none", () => {
    expect(
      buildLeaseFolderName({
        unitNumber: "2744 23 AVE SW",
        tenantNames: ["A B"],
        priorFolderNames: ["3. 2744 23 AVE SW - X", "9. 2744 23 AVE SW - Y"],
      }),
    ).toBe("2744 23 AVE SW - A B");
    expect(
      buildLeaseFolderName({ unitNumber: "3220B", tenantNames: ["Taylor"], priorFolderNames: ["3220B Smith"] }),
    ).toBe("3220B - Taylor");
  });

  it("falls back to 'New tenant' with no names", () => {
    expect(
      buildLeaseFolderName({ unitNumber: "2744B 23 AVE SW", tenantNames: [], priorFolderNames: ["4. 2744B 23 AVE SW - Q"] }),
    ).toBe("4. 2744B 23 AVE SW - New tenant");
  });
});
