// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import JobsAdmin from "./JobsAdmin";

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

const NOW = 1_800_000_000;
const mail = { id: 1, custom: false, title: "Postfach abrufen", description: "Macht Tickets.", url: null, schedule: "*/5 * * * *", defaultSchedule: "*/5 * * * *", enabled: true, nextRun: NOW + 60, running: false, lastStarted: NOW - 240, lastOk: false, lastMessage: "Postfach zu" };
const own = { ...mail, id: 2, custom: true, title: "Sicherung", description: "", url: "https://example.com/backup", schedule: "0 3 * * *", defaultSchedule: null, lastStarted: null, lastOk: null, lastMessage: null };
const list = (jobs: unknown[], extern: number | null = NOW - 30) => ({ "GET /admin/jobs": { jobs, heartbeat: { request: NOW - 600, extern }, now: NOW } });

describe("JobsAdmin", () => {
  it("shows schedule, failure and who drives the backend", async () => {
    mockApi(list([mail, own]));
    render(<JobsAdmin />);
    expect(await screen.findByText(/Alle 5 Minuten, nächster Lauf/)).toBeTruthy();
    expect(screen.getByText(/Fehlgeschlagen .*: Postfach zu/)).toBeTruthy();
    expect(screen.getByText(/Taktgeber von außen läuft/)).toBeTruthy();
    // A module's job can be switched off, not deleted.
    expect(screen.queryByRole("button", { name: "Postfach abrufen: Löschen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Sicherung: Löschen" })).toBeTruthy();
  });

  it("names the address to call when nothing drives it from outside", async () => {
    mockApi(list([mail], null));
    render(<JobsAdmin />);
    expect(await screen.findByText(/nur, wenn jemand eine Seite aufruft \(zuletzt vor 10 Minuten\)/)).toBeTruthy();
    expect(screen.getByText(/\/jobs\/tick$/)).toBeTruthy();
  });

  it("creates a weekly job", async () => {
    const calls = mockApi(list([mail]));
    const u = userEvent.setup();
    render(<JobsAdmin />);
    await u.click(await screen.findByRole("button", { name: "Neuer Zeitplan" }));
    await u.type(screen.getByLabelText("Name"), "Sicherung");
    await u.type(screen.getByLabelText("Adresse, die abgerufen wird"), "https://example.com/b");
    await u.selectOptions(screen.getByLabelText("Wann"), "weekly");
    await u.selectOptions(screen.getByLabelText("Wochentag"), "Freitag");
    await u.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(calls.find((c) => c.method === "POST")).toEqual({
      method: "POST", path: "/admin/jobs", body: { title: "Sicherung", url: "https://example.com/b", schedule: "0 6 * * 5", enabled: true },
    }));
    await waitFor(() => expect(screen.queryByLabelText("Wochentag")).toBeNull());
  });

  it("keeps the module's own schedule as the default when switching off", async () => {
    const calls = mockApi(list([mail]));
    render(<JobsAdmin />);
    await userEvent.click(await screen.findByRole("button", { name: "Postfach abrufen: Ausschalten" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toMatchObject({ schedule: null, enabled: false }));
  });

  it("keeps the form open with the reason when the API refuses", async () => {
    mockApi({ ...list([own]), "PUT /admin/jobs/2": { error: "Die Adresse muss mit https:// beginnen." } }, { "PUT /admin/jobs/2": 422 });
    render(<JobsAdmin />);
    await userEvent.click(await screen.findByRole("button", { name: "Sicherung: Bearbeiten" }));
    const form = screen.getByRole("form", { name: "Sicherung bearbeiten" });
    await userEvent.click(within(form).getByRole("button", { name: "Speichern" }));
    expect(await within(form).findByText("Die Adresse muss mit https:// beginnen.")).toBeTruthy();
  });

  it("switches off a one-time job that is still to come", async () => {
    const calls = mockApi(list([{ ...own, schedule: "" }]));
    render(<JobsAdmin />);
    await userEvent.click(await screen.findByRole("button", { name: "Sicherung: Ausschalten" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toMatchObject({ schedule: "", enabled: false }));
  });

  it("asks for a new date before a finished one-time job runs again", async () => {
    const calls = mockApi(list([{ ...own, schedule: "", enabled: false, nextRun: null }]));
    render(<JobsAdmin />);
    await userEvent.click(await screen.findByRole("button", { name: "Sicherung: Einschalten" }));
    expect(screen.getByLabelText("Zeitpunkt (Berlin)")).toBeTruthy();
    expect(calls.filter((c) => c.method !== "GET")).toEqual([]);
  });
});
