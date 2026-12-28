// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { initNavGroups, NAV_GROUPS_KEY } from "./navGroups";

const nav = (key: string) =>
  `<div data-nav-group="${key}"><button data-nav-group-toggle aria-expanded="true"><span>${key}</span></button></div>`;

const groups = (key: string) => [...document.querySelectorAll<HTMLElement>(`[data-nav-group="${key}"]`)];
const state = (key: string) =>
  groups(key).map((g) => [g.hasAttribute("data-nav-closed"), g.querySelector("button")!.getAttribute("aria-expanded")]);
const click = (key: string) => groups(key)[0]!.querySelector("span")!.click();

const SHUT = [true, "false"];
const OPEN = [false, "true"];

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  // Rail and drawer.
  document.body.innerHTML = nav("content") + nav("support") + nav("content");
});

describe("initNavGroups", () => {
  it("folds one group in the rail and the drawer, remembers it and opens it again", () => {
    initNavGroups();
    // Every navigation initialises again; a second listener would undo the click.
    initNavGroups();
    click("content");
    expect(state("content")).toEqual([SHUT, SHUT]);
    expect(state("support")).toEqual([OPEN]);
    expect(JSON.parse(localStorage.getItem(NAV_GROUPS_KEY)!)).toEqual(["content"]);
    click("content");
    expect(state("content")).toEqual([OPEN, OPEN]);
    expect(JSON.parse(localStorage.getItem(NAV_GROUPS_KEY)!)).toEqual([]);
  });

  it("restores the stored groups", () => {
    localStorage.setItem(NAV_GROUPS_KEY, '["support"]');
    initNavGroups();
    expect(state("support")).toEqual([SHUT]);
    expect(state("content")).toEqual([OPEN, OPEN]);
  });

  it.each(["{", "null", '{"a":1}'])("opens everything on a broken store: %s", (stored) => {
    localStorage.setItem(NAV_GROUPS_KEY, stored);
    initNavGroups();
    expect(state("content")).toEqual([OPEN, OPEN]);
  });

  it("still folds when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    initNavGroups();
    click("content");
    expect(state("content")).toEqual([SHUT, SHUT]);
  });
});
