import { describe, expect, it } from "vitest";
import { activeSection, groupSections, sectionFromHash } from "./settingsSections";

const s = (id: string) => ({ id, label: id });

describe("groupSections", () => {
  it("puts every section under exactly one heading, in page order", () => {
    const groups = groupSections([s("mail"), s("stripe"), s("blog-cms"), s("support-tickets"), s("cors")]);
    expect(groups.map((g) => [g.label, g.sections.map((x) => x.id)])).toEqual([
      ["Kommunikation", ["mail", "support-tickets"]],
      ["Website und Inhalte", ["blog-cms"]],
      ["Verkauf und Abrechnung", ["stripe"]],
      ["Technik und Zugänge", ["cors"]],
    ]);
  });

  it("keeps a section of an unknown extension reachable", () => {
    expect(groupSections([s("brandneu"), s("constructor")])).toEqual([
      { id: "other", label: "Weitere", sections: [s("brandneu"), s("constructor")] },
    ]);
  });
});

describe("sectionFromHash", () => {
  it("reads the anchor the setup wizard and the quick search link to", () => {
    expect(sectionFromHash("#settings-support-tickets")).toBe("support-tickets");
  });

  it.each(["", "#", "#main", "#settings-", "#settings-a b"])("ignores %j", (hash) => {
    expect(sectionFromHash(hash)).toBeNull();
  });
});

describe("activeSection", () => {
  const visible = ["mail", "stripe", "cors"];

  it("follows the address", () => {
    expect(activeSection("#settings-stripe", visible, "mail")).toBe("stripe");
  });

  it("does not open a section this account may not see", () => {
    expect(activeSection("#settings-shop", visible, null)).toBe("mail");
  });

  it("stays where it is when the address names nothing", () => {
    expect(activeSection("", visible, "cors")).toBe("cors");
  });

  it("leaves a section that was taken away", () => {
    expect(activeSection("", ["stripe"], "mail")).toBe("stripe");
    expect(activeSection("", [], "mail")).toBeNull();
  });
});
