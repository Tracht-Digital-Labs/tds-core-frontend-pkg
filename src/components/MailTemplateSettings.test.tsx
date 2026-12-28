// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MailTemplateSettings from "./MailTemplateSettings";

const defaults = { subject: "Neue Anfrage von {{name}}", heading: "Neue Anfrage", body: "Hallo {{name}}", button: "" };
const template = {
  id: "contact-tickets:new",
  title: "Neue Kontaktanfrage",
  description: "Geht an die Verwaltung.",
  texts: { ...defaults, heading: "Geändert" },
  defaults,
  changed: true,
  placeholders: [{ name: "name", label: "Name des Absenders", sample: "Erika", required_in: null }],
};
const frame = { logo_url: "", footer: "Fuß", footer_en: "Footer" };

let calls: { url: string; method: string; body: unknown }[];
let answers: Record<string, () => Response>;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

beforeEach(() => {
  calls = [];
  answers = {
    GET: () => json({ templates: [template], frame, frame_defaults: frame }),
    PUT: () => json({ ...template, texts: defaults, changed: false }),
    preview: () => json({ subject: "Neue Anfrage von Erika", html: "<p>Hallo Erika</p>", text: "" }),
    test: () => json({ ok: true, to: "admin@example.de" }),
  };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return (answers[/\/(preview|test)$/.exec(url)?.[1] ?? method] as () => Response)();
  });
});

afterEach(cleanup);

const open = async () => {
  render(<MailTemplateSettings />);
  await userEvent.click(await screen.findByRole("button", { name: "Neue Kontaktanfrage: Bearbeiten" }));
};
const puts = () => calls.filter((c) => c.method === "PUT");

describe("MailTemplateSettings", () => {
  it("marks a changed mail and shows the text in use", async () => {
    await open();
    expect(screen.getByText("Angepasst")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Überschrift").value).toBe("Geändert");
  });

  it("previews the draft in a frame that cannot run anything", async () => {
    await open();
    const preview = await screen.findByTitle<HTMLIFrameElement>("Vorschau der E-Mail");
    expect(preview.getAttribute("sandbox")).toBe("");
    expect(preview.srcdoc).toContain("Hallo Erika");
    expect(puts()).toEqual([]);
  });

  it("inserts a placeholder at the cursor of the field used last", async () => {
    await open();
    const heading = screen.getByLabelText<HTMLInputElement>("Überschrift");
    await userEvent.click(heading);
    heading.setSelectionRange(0, 0);
    await userEvent.click(screen.getByRole("button", { name: "Name des Absenders einfügen" }));
    expect(heading.value).toBe("{{name}}Geändert");
  });

  it("brings the default text back only when it is saved", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Standardtext einsetzen" }));
    expect(screen.getByLabelText<HTMLInputElement>("Überschrift").value).toBe("Neue Anfrage");
    expect(puts()).toEqual([]);
    const form = screen.getByRole("form", { name: "Neue Kontaktanfrage bearbeiten" });
    await userEvent.click(form.querySelector<HTMLButtonElement>("button[type=submit]")!);
    await waitFor(() => expect(screen.queryByText("Angepasst")).toBeNull());
    expect(puts()[0]?.body).toEqual(defaults);
  });

  it("keeps the form open and names the reason of a refusal", async () => {
    answers.PUT = () => json({ error: "Den Platzhalter {{foo}} gibt es hier nicht." }, 422);
    await open();
    const form = screen.getByRole("form", { name: "Neue Kontaktanfrage bearbeiten" });
    await userEvent.click(form.querySelector<HTMLButtonElement>("button[type=submit]")!);
    expect(await screen.findByText(/\{\{foo\}\}/)).toBeTruthy();
    expect(screen.getByLabelText("Betreff")).toBeTruthy();
  });

  it("sends the unsaved draft as a test mail", async () => {
    await open();
    await userEvent.type(screen.getByLabelText("Überschrift"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Testmail an mich" }));
    await waitFor(() => expect(calls.find((c) => c.url.endsWith("/test"))?.body).toMatchObject({ heading: "Geändert!" }));
    expect(puts()).toEqual([]);
  });

  it("saves logo and footer on their own route", async () => {
    answers.PUT = () => json({ logo_url: "https://example.de/l.png", footer: "Fuß", footer_en: "Footer" });
    render(<MailTemplateSettings />);
    await userEvent.type(await screen.findByLabelText("Adresse eines eigenen Logos"), "https://example.de/l.png");
    await userEvent.click(screen.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(puts()[0]).toMatchObject({ body: { logo_url: "https://example.de/l.png", footer: "Fuß", footer_en: "Footer" } }));
    expect(puts()[0]?.url.endsWith("/admin/mail/frame")).toBe(true);
  });
});
