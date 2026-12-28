// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import SeoOverview from "./SeoOverview";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockApi(answers: Record<string, unknown>, statuses: Record<string, number> = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const path = new URL(String(input), "http://x").pathname;
    calls.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const key = `${method} ${path}`;
    return new Response(JSON.stringify(answers[key] ?? { ok: true }), { status: statuses[key] ?? 200 });
  }));
  return calls;
}

const o = "https://blog.example.de";
const site = { origin: o, name: "Ratgeber", indexnowKey: "abcdefgh12", readAt: 1, submittedAt: null, submitError: null, issues: [{ area: "geo", level: "warn", text: "Die llms.txt fehlt." }] };
const page = (id: number, path: string, seo: number, issues: unknown[] = []) => ({ id, origin: o, url: o + path, title: `Titel ${path}`, checkedAt: 1, scores: { seo, geo: 100, aeo: 90 }, issues });
const data = { "GET /admin/seo": { sites: [site], pages: [page(1, "/gut", 100), page(2, "/schwach", 50, [{ area: "seo", level: "error", text: "Die Meta-Beschreibung fehlt." }])] } };

describe("SeoOverview", () => {
  it("shows averages and puts the weakest page first", async () => {
    mockApi(data);
    render(<SeoOverview />);
    expect(await screen.findByText("75")).toBeTruthy();
    expect(screen.getByText(/Die llms.txt fehlt/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Jetzt prüfen/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["Titel /schwach: Jetzt prüfen", "Titel /gut: Jetzt prüfen"]);
  });

  it("filters by area and by text", async () => {
    mockApi(data);
    render(<SeoOverview />);
    await userEvent.selectOptions(await screen.findByLabelText("Hinweise"), "seo");
    expect(screen.queryByText("Titel /gut")).toBeNull();
    expect(screen.getByText(/Meta-Beschreibung fehlt/)).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Suche"), "nichts");
    expect(screen.getByText("Keine Seite passt dazu.")).toBeTruthy();
  });

  it("checks one page now and reloads", async () => {
    const calls = mockApi(data);
    render(<SeoOverview />);
    await userEvent.click(await screen.findByRole("button", { name: "Titel /gut: Jetzt prüfen" }));
    await waitFor(() => expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /admin/seo", "POST /admin/seo/pages/1/check", "GET /admin/seo"]));
  });

  it("saves the whole list of sites", async () => {
    const calls = mockApi(data);
    render(<SeoOverview />);
    await userEvent.click(await screen.findByRole("button", { name: "Websites verwalten" }));
    const form = screen.getByRole("form", { name: "Websites verwalten" });
    await userEvent.clear(within(form).getByLabelText(/IndexNow/));
    await userEvent.click(within(form).getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")).toMatchObject({ path: "/admin/seo/sites", body: { sites: [{ origin: o, name: "Ratgeber", indexnowKey: "" }] } }));
  });
});
