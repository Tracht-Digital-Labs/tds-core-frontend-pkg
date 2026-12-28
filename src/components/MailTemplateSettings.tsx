import { useEffect, useRef, useState } from "react";
import { describeFailure, FormAlert, Spinner, toast } from "@tracht-digital-labs/tds-shared/components";
import { API_BASE, frontendFetch } from "../lib/auth";

interface Texts {
  subject: string;
  heading: string;
  body: string;
  button: string;
}

interface Placeholder {
  name: string;
  label: string;
  sample: string;
  required_in: "subject" | "body" | null;
}

interface Template {
  id: string;
  title: string;
  description: string;
  texts: Texts;
  defaults: Texts;
  changed: boolean;
  placeholders: Placeholder[];
}

interface Frame {
  logo_url: string;
  footer: string;
  /** Missing from an API older than the panel; the field is hidden then. */
  footer_en?: string;
}

interface Payload {
  templates: Template[];
  frame: Frame;
  frame_defaults: Frame;
}

const LIST = `${API_BASE}/admin/mail/templates`;
const FRAME = `${API_BASE}/admin/mail/frame`;
const PREVIEW_DELAY_MS = 400;

const send = (url: string, method: string, body: unknown) =>
  frontendFetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);

/** The API's own reason when it names one, else the general description. */
async function failure(res: Response | null, what: string): Promise<string> {
  const said = (await res?.json().catch(() => null)) as { error?: string } | null | undefined;
  return said?.error && (res?.status === 422 || res?.status === 502)
    ? said.error
    : describeFailure(res, what, { adminOnly: true });
}

/** *E-Mail-Vorlagen*: the wording of every automatic mail, and the logo and footer around all of them. */
export default function MailTemplateSettings() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await frontendFetch(LIST).catch(() => null);
      if (!res?.ok) {
        setError(describeFailure(res, "E-Mail-Vorlagen konnten nicht geladen werden", { adminOnly: true }));
        return;
      }
      setData((await res.json()) as Payload);
    })();
  }, []);

  if (error) return <FormAlert message={error} />;
  if (!data) return <Spinner />;

  return (
    <div className="tds-settings-section__body tds-stack">
      <p className="marginalia">
        Diese E-Mails verschickt das System selbst. Die automatischen Antworten auf E-Mails an das Support-Postfach stehen
        bei den <a href="#settings-support-tickets">Support-Tickets</a>.
      </p>
      <ul className="tds-list">
        {data.templates.map((template) => (
          <li key={template.id} className="tds-list__row flex-wrap">
            <div className="min-w-0 flex-1 basis-72">
              <p className="font-semibold">
                {template.title} {template.changed ? <span className="status-pill status-pill--info">Angepasst</span> : null}
              </p>
              <p className="marginalia">{template.description}</p>
            </div>
            {editing === template.id ? (
              <div className="basis-full">
                <TemplateForm
                  template={template}
                  frame={data.frame}
                  onClose={() => setEditing(null)}
                  onSaved={(saved) =>
                    setData((d) => d && { ...d, templates: d.templates.map((t) => (t.id === saved.id ? saved : t)) })
                  }
                />
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-ghost ml-auto"
                aria-label={`${template.title}: Bearbeiten`}
                onClick={() => setEditing(template.id)}
              >
                Bearbeiten
              </button>
            )}
          </li>
        ))}
      </ul>
      <hr />
      <FrameForm frame={data.frame} defaults={data.frame_defaults} onSaved={(frame) => setData((d) => d && { ...d, frame })} />
    </div>
  );
}

function TemplateForm({
  template,
  frame,
  onClose,
  onSaved,
}: {
  template: Template;
  frame: Frame;
  onClose: () => void;
  onSaved: (saved: Template) => void;
}) {
  const [texts, setTexts] = useState(template.texts);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  /** Where a placeholder button inserts: the field used last. */
  const target = useRef<{ part: keyof Texts; field: HTMLInputElement | HTMLTextAreaElement } | null>(null);
  const url = `${LIST}/${template.id}`;
  const isDefault = (Object.keys(texts) as (keyof Texts)[]).every((part) => texts[part] === template.defaults[part]);

  const field = (part: keyof Texts) => ({
    value: texts[part],
    onChange: (e: { target: { value: string } }) => setTexts((t) => ({ ...t, [part]: e.target.value })),
    onFocus: (e: { currentTarget: HTMLInputElement | HTMLTextAreaElement }) => {
      target.current = { part, field: e.currentTarget };
    },
  });

  const insert = (name: string) => {
    const { part, field: el } = target.current ?? { part: "body" as const, field: null };
    const start = el?.selectionStart ?? texts[part].length;
    const end = el?.selectionEnd ?? start;
    const token = `{{${name}}}`;
    setTexts((t) => ({ ...t, [part]: t[part].slice(0, start) + token + t[part].slice(end) }));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const save = async () => {
    setBusy("save");
    const res = await send(url, "PUT", texts);
    setBusy(null);
    if (!res?.ok) {
      setError(await failure(res, "Nicht gespeichert"));
      return;
    }
    onSaved((await res.json()) as Template);
    toast.success("Vorlage gespeichert.");
    onClose();
  };

  const sendTest = async () => {
    setBusy("test");
    const res = await send(`${url}/test`, "POST", texts);
    setBusy(null);
    if (!res?.ok) {
      setError(await failure(res, "Testmail nicht verschickt"));
      return;
    }
    setError(null);
    toast.success(`Testmail an ${((await res.json()) as { to: string }).to} übergeben.`);
  };

  return (
    <form
      className="tds-card tds-stack"
      aria-label={`${template.title} bearbeiten`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <FormAlert message={error} />
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="tds-stack min-w-0">
          <label className="block">
            <span className="text-sm font-semibold">Betreff</span>
            <input className="field-boxed" {...field("subject")} maxLength={200} required />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Überschrift</span>
            <input className="field-boxed" {...field("heading")} maxLength={200} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Text</span>
            <textarea className="field-boxed" {...field("body")} rows={14} maxLength={10000} required />
          </label>
          {template.defaults.button ? (
            <label className="block">
              <span className="text-sm font-semibold">Beschriftung des Knopfs</span>
              <input className="field-boxed" {...field("button")} maxLength={60} required />
            </label>
          ) : null}
          {template.placeholders.length > 0 ? (
            <div>
              <p className="text-sm font-semibold">Platzhalter</p>
              <p className="marginalia">Ein Klick fügt den Platzhalter in das zuletzt benutzte Feld ein.</p>
              <ul className="tds-stack tds-stack--tight">
                {template.placeholders.map((p) => (
                  <li key={p.name} className="text-sm">
                    <button type="button" className="chip" aria-label={`${p.label} einfügen`} onClick={() => insert(p.name)}>
                      <code>{`{{${p.name}}}`}</code>
                    </button>{" "}
                    {p.label}
                    {p.required_in ? ` (muss im ${p.required_in === "subject" ? "Betreff" : "Text"} bleiben)` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="marginalia">
            Eine Leerzeile beginnt einen Absatz, <code>{"> "}</code> am Zeilenanfang setzt einen Kasten,{" "}
            <code>**fett**</code> und <code>[Text](https://…)</code> gehen auch.
            {template.defaults.button ? <> <code>{"{{button}}"}</code> in einer eigenen Zeile setzt den Knopf.</> : null}{" "}
            {template.placeholders.length > 0 ? "Eine Zeile, deren Platzhalter alle leer sind, entfällt." : null}
          </p>
        </div>
        <Preview url={`${url}/preview`} texts={texts} frame={frame} />
      </div>
      <div className="tds-toolbar justify-end">
        <button type="button" className="btn btn-ghost" disabled={isDefault} onClick={() => setTexts(template.defaults)}>
          Standardtext einsetzen
        </button>
        <button type="button" className="btn btn-ghost" disabled={busy !== null} onClick={() => void sendTest()}>
          {busy === "test" ? <Spinner size="sm" /> : "Testmail an mich"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Abbrechen
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy !== null}>
          {busy === "save" ? <Spinner size="sm" /> : "Speichern"}
        </button>
      </div>
    </form>
  );
}

/** The draft as the API would send it, with example values. Keeps the last good one while a text is incomplete. */
function Preview({ url, texts, frame }: { url: string; texts: Texts; frame: Frame }) {
  const [mail, setMail] = useState<{ subject: string; html: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      const res = await send(url, "POST", texts);
      const next = res?.ok ? ((await res.json()) as { subject: string; html: string }) : null;
      const reason = next ? null : await failure(res, "Keine Vorschau");
      if (stale) return;
      if (next) setMail(next);
      setError(reason);
    }, PREVIEW_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [url, texts, frame]);

  return (
    <div className="tds-stack min-w-0">
      <p className="text-sm font-semibold">Vorschau mit Beispielwerten</p>
      {error ? <p className="text-sm" role="status" style={{ color: "var(--color-danger)" }}>{error}</p> : null}
      {mail ? (
        <>
          <p className="text-sm break-words">Betreff: {mail.subject}</p>
          {/* No scripts, no same origin: the mail is shown, never run. */}
          <iframe
            title="Vorschau der E-Mail"
            sandbox=""
            srcDoc={mail.html}
            style={{ width: "100%", height: "40rem", border: "1px solid var(--color-line)", background: "#fff" }}
          />
        </>
      ) : error ? null : (
        <Spinner />
      )}
    </div>
  );
}

function FrameForm({ frame, defaults, onSaved }: { frame: Frame; defaults: Frame; onSaved: (frame: Frame) => void }) {
  const [draft, setDraft] = useState(frame);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const res = await send(FRAME, "PUT", draft);
    setBusy(false);
    if (!res?.ok) {
      setError(await failure(res, "Nicht gespeichert"));
      return;
    }
    const saved = (await res.json()) as Frame;
    setError(null);
    setDraft(saved);
    onSaved(saved);
    toast.success("Logo und Fußzeile gespeichert.");
  };

  return (
    <form
      className="tds-stack"
      aria-label="Logo und Fußzeile"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h3 className="text-sm font-semibold">Logo und Fußzeile</h3>
      <p className="marginalia">Beides steht in jeder E-Mail, die das System verschickt.</p>
      <FormAlert message={error} />
      <label className="block">
        <span className="text-sm font-semibold">Adresse eines eigenen Logos</span>
        <input
          className="field-boxed"
          type="url"
          value={draft.logo_url}
          placeholder="leer = Logo von Tracht Digital Solutions"
          onChange={(e) => setDraft({ ...draft, logo_url: e.target.value })}
        />
      </label>
      <p className="marginalia">
        Das Logo steht 50 Pixel hoch auf dunkelblauem Grund. Das eingebaute Logo wird mitgeschickt, ein eigenes laden viele
        E-Mail-Programme erst nach einem Klick.
      </p>
      <label className="block">
        <span className="text-sm font-semibold">Fußzeile</span>
        <textarea
          className="field-boxed"
          rows={3}
          maxLength={1000}
          value={draft.footer}
          placeholder={defaults.footer}
          onChange={(e) => setDraft({ ...draft, footer: e.target.value })}
        />
      </label>
      {draft.footer_en !== undefined ? (
        <label className="block">
          <span className="text-sm font-semibold">Fußzeile der englischen E-Mails</span>
          <textarea
            className="field-boxed"
            rows={3}
            maxLength={1000}
            value={draft.footer_en}
            placeholder={defaults.footer_en}
            onChange={(e) => setDraft({ ...draft, footer_en: e.target.value })}
          />
        </label>
      ) : null}
      <div className="tds-toolbar">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? <Spinner size="sm" /> : "Speichern"}
        </button>
        <span className="marginalia">Leere Felder stellen die Vorgabe wieder her.</span>
      </div>
    </form>
  );
}
