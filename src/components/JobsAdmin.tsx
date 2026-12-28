import { useCallback, useEffect, useState } from "react";
import { ConfirmDialog, describeFailure, FormAlert, Spinner, toast } from "@tracht-digital-labs/tds-shared/components";
import { API_BASE, frontendFetch } from "../lib/auth";
import {
  ago,
  berlinSeconds,
  describeSchedule,
  EMPTY_SCHEDULE,
  MINUTE_STEPS,
  parseSchedule,
  showTime,
  toBerlinInput,
  toCron,
  WEEKDAYS,
  type ScheduleForm,
} from "../lib/schedule";

interface Job {
  id: number;
  custom: boolean;
  title: string;
  description: string;
  url: string | null;
  schedule: string;
  defaultSchedule: string | null;
  enabled: boolean;
  nextRun: number | null;
  running: boolean;
  lastStarted: number | null;
  lastOk: boolean | null;
  lastMessage: string | null;
}

interface Payload {
  jobs: Job[];
  heartbeat: { request: number | null; extern: number | null };
  now: number;
}

const ENDPOINT = `${API_BASE}/admin/jobs`;
const TICK_URL = `${API_BASE}/jobs/tick`;
/** An outside caller comes every minute or so; quiet for longer, it is gone. */
const EXTERN_STALE = 3600;

const send = (url: string, method: string, body?: unknown) =>
  frontendFetch(url, {
    method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  }).catch(() => null);

async function failure(res: Response | null, what: string): Promise<string> {
  const said = (await res?.json().catch(() => null)) as { error?: string } | null | undefined;
  return res && res.status < 500 && said?.error && said.error !== "Forbidden" ? said.error : describeFailure(res, what, { adminOnly: true });
}

/** *Zeitpläne*: what the backend does by itself, when, and how it went. */
export default function JobsAdmin() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Job | "new" | null>(null);
  const [removing, setRemoving] = useState<Job | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    const res = await frontendFetch(ENDPOINT).catch(() => null);
    if (!res?.ok) {
      setError(describeFailure(res, "Zeitpläne konnten nicht geladen werden", { adminOnly: true }));
      return;
    }
    setError(null);
    setData((await res.json()) as Payload);
  }, []);

  useEffect(() => void load(), [load]);

  const act = async (job: Job, request: () => Promise<Response | null>, done: string, failed: string) => {
    setBusy(job.id);
    const res = await request();
    if (res?.ok) toast.success(done);
    else toast.danger(await failure(res, failed));
    await load();
    setBusy(null);
  };

  if (error) return <FormAlert message={error} />;
  if (!data) return <Spinner />;

  const toggle = (job: Job) => {
    // A one-time job needs a new date before it can run again.
    if (job.schedule === "" && !job.enabled) return setEditing(job);
    void act(
      job,
      () => send(`${ENDPOINT}/${job.id}`, "PUT", {
        title: job.title,
        url: job.url,
        schedule: job.schedule === job.defaultSchedule ? null : job.schedule,
        enabled: !job.enabled,
      }),
      job.enabled ? `„${job.title}“ ist ausgeschaltet.` : `„${job.title}“ ist eingeschaltet.`,
      "Nicht gespeichert",
    );
  };

  return (
    <div className="tds-stack">
      <Heartbeat {...data} />
      <div className="tds-toolbar justify-end">
        <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
          Neuer Zeitplan
        </button>
      </div>
      {editing === "new" ? (
        <JobForm job={null} onClose={() => setEditing(null)} onSaved={load} />
      ) : null}
      <ul className="tds-list">
        {data.jobs.map((job) => (
          <li key={job.id} className="tds-list__row flex-wrap">
            <div className="min-w-0 flex-1 basis-72">
              <p className="font-semibold">
                {job.title} {job.enabled ? null : <span className="status-pill status-pill--muted">Ausgeschaltet</span>}
              </p>
              {job.description || job.url ? <p className="marginalia break-words">{job.description || job.url}</p> : null}
              <p className="marginalia">
                {describeSchedule(job.schedule)}
                {job.enabled && job.nextRun !== null ? `, nächster Lauf ${showTime(job.nextRun)}` : null}
              </p>
              <LastRun job={job} />
            </div>
            <div className="tds-toolbar ml-auto">
              <button
                type="button"
                className="btn btn-ghost"
                aria-label={`${job.title}: Jetzt ausführen`}
                disabled={busy !== null || job.running}
                onClick={() =>
                  void act(job, () => send(`${ENDPOINT}/${job.id}/run`, "POST"), `„${job.title}“ ist gelaufen.`, "Nicht ausgeführt")
                }
              >
                {busy === job.id ? <Spinner size="sm" /> : "Jetzt ausführen"}
              </button>
              <button type="button" className="btn btn-ghost" aria-label={`${job.title}: Bearbeiten`} onClick={() => setEditing(job)}>
                Bearbeiten
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                aria-label={`${job.title}: ${job.enabled ? "Ausschalten" : "Einschalten"}`}
                disabled={busy !== null}
                onClick={() => toggle(job)}
              >
                {job.enabled ? "Ausschalten" : "Einschalten"}
              </button>
              {job.custom ? (
                <button type="button" className="btn btn-danger" aria-label={`${job.title}: Löschen`} onClick={() => setRemoving(job)}>
                  Löschen
                </button>
              ) : null}
            </div>
            {editing !== "new" && editing?.id === job.id ? (
              <div className="basis-full">
                <JobForm job={job} onClose={() => setEditing(null)} onSaved={load} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={removing !== null}
        title={`Zeitplan „${removing?.title ?? ""}“ löschen?`}
        message="Das lässt sich nicht rückgängig machen."
        busy={busy !== null}
        onConfirm={() => {
          const job = removing;
          if (job) void act(job, () => send(`${ENDPOINT}/${job.id}`, "DELETE"), "Zeitplan gelöscht.", "Nicht gelöscht").then(() => setRemoving(null));
        }}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}

function LastRun({ job }: { job: Job }) {
  if (job.running) return <p className="marginalia">Läuft gerade.</p>;
  if (job.lastStarted === null) return <p className="marginalia">Noch nicht gelaufen.</p>;
  return (
    <p className={job.lastOk ? "marginalia" : "text-sm"} style={job.lastOk ? undefined : { color: "var(--color-danger)" }}>
      {job.lastOk ? "Zuletzt" : "Fehlgeschlagen"} {showTime(job.lastStarted)}: {job.lastMessage}
    </p>
  );
}

/** Whether something keeps the backend going when nobody visits. */
function Heartbeat({ heartbeat, now }: Payload) {
  const extern = heartbeat.extern === null ? null : now - heartbeat.extern;
  if (extern !== null && extern < EXTERN_STALE) {
    return <p className="marginalia">Der Taktgeber von außen läuft, zuletzt {ago(extern)}.</p>;
  }
  const request = heartbeat.request === null ? null : now - heartbeat.request;
  return (
    <div className="tds-alert tds-alert--info">
      <div className="tds-stack">
      <p>
        Zurzeit arbeitet das Backend nur, wenn jemand eine Seite aufruft
        {request === null ? "" : ` (zuletzt ${ago(request)})`}. Bei wenig Besuch laufen Aufgaben dadurch verspätet.
      </p>
      <p>
        Für pünktliche Läufe richten Sie bei Ihrem Hoster eine geplante Aufgabe vom Typ „URL abrufen“ ein, die jede Minute diese
        Adresse aufruft: <code className="break-all">{TICK_URL}</code>
      </p>
      </div>
    </div>
  );
}

const KINDS: [ScheduleForm["kind"], string][] = [
  ["minutes", "Alle paar Minuten"],
  ["hourly", "Jede volle Stunde"],
  ["daily", "Täglich"],
  ["weekly", "Wöchentlich"],
  ["monthly", "Monatlich"],
  ["once", "Einmalig"],
  ["cron", "Eigener Cron-Ausdruck"],
];

function JobForm({ job, onClose, onSaved }: { job: Job | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [title, setTitle] = useState(job?.title ?? "");
  const [url, setUrl] = useState(job?.url ?? "");
  const [form, setForm] = useState<ScheduleForm>(() =>
    job === null
      ? EMPTY_SCHEDULE
      : job.schedule === ""
        ? { ...EMPTY_SCHEDULE, kind: "once", at: job.nextRun === null ? "" : toBerlinInput(job.nextRun) }
        : parseSchedule(job.schedule),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const own = job === null || job.custom;
  const set = (patch: Partial<ScheduleForm>) => setForm((f) => ({ ...f, ...patch }));

  const save = async () => {
    const schedule = toCron(form);
    setBusy(true);
    const res = await send(job === null ? ENDPOINT : `${ENDPOINT}/${job.id}`, job === null ? "POST" : "PUT", {
      ...(own ? { title, url } : {}),
      // Back on the module's own schedule, a later change of it applies again.
      schedule: schedule === job?.defaultSchedule ? null : schedule,
      ...(form.kind === "once" ? { runAt: berlinSeconds(form.at) } : {}),
      // Giving a finished one-time job a date is what switches it on again.
      enabled: form.kind === "once" || (job?.enabled ?? true),
    });
    if (!res?.ok) {
      setError(await failure(res, "Nicht gespeichert"));
      setBusy(false);
      return;
    }
    toast.success("Zeitplan gespeichert.");
    await onSaved();
    onClose();
  };

  return (
    <form
      className="tds-card tds-stack"
      aria-label={job === null ? "Neuer Zeitplan" : `${job.title} bearbeiten`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <FormAlert message={error} />
      {own ? (
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-semibold">Name</span>
            <input className="field-boxed" value={title} maxLength={150} required onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Adresse, die abgerufen wird</span>
            <input className="field-boxed" type="url" value={url} placeholder="https://" required onChange={(e) => setUrl(e.target.value)} />
          </label>
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block">
          <span className="text-sm font-semibold">Wann</span>
          <select className="field-boxed" value={form.kind} onChange={(e) => set({ kind: e.target.value as ScheduleForm["kind"] })}>
            {KINDS.filter(([kind]) => own || kind !== "once").map(([kind, label]) => (
              <option key={kind} value={kind}>{label}</option>
            ))}
          </select>
        </label>
        {form.kind === "minutes" ? (
          <label className="block">
            <span className="text-sm font-semibold">Abstand</span>
            <select className="field-boxed" value={form.minutes} onChange={(e) => set({ minutes: Number(e.target.value) })}>
              {MINUTE_STEPS.map((m) => <option key={m} value={m}>{m} Minuten</option>)}
            </select>
          </label>
        ) : null}
        {form.kind === "weekly" ? (
          <label className="block">
            <span className="text-sm font-semibold">Wochentag</span>
            <select className="field-boxed" value={form.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>
              {WEEKDAYS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
            </select>
          </label>
        ) : null}
        {form.kind === "monthly" ? (
          <label className="block">
            <span className="text-sm font-semibold">Tag im Monat</span>
            <input className="field-boxed" type="number" min={1} max={31} required value={form.day} onChange={(e) => set({ day: Number(e.target.value) })} />
          </label>
        ) : null}
        {form.kind === "daily" || form.kind === "weekly" || form.kind === "monthly" ? (
          <label className="block">
            <span className="text-sm font-semibold">Uhrzeit (Berlin)</span>
            <input className="field-boxed" type="time" required value={form.time} onChange={(e) => set({ time: e.target.value })} />
          </label>
        ) : null}
        {form.kind === "once" ? (
          <label className="block">
            <span className="text-sm font-semibold">Zeitpunkt (Berlin)</span>
            <input className="field-boxed" type="datetime-local" required value={form.at} onChange={(e) => set({ at: e.target.value })} />
          </label>
        ) : null}
        {form.kind === "cron" ? (
          <label className="block">
            <span className="text-sm font-semibold">Minute, Stunde, Tag, Monat, Wochentag</span>
            <input className="field-boxed" required value={form.cron} placeholder="0 8 * * 1-5" spellCheck={false} onChange={(e) => set({ cron: e.target.value })} />
          </label>
        ) : null}
      </div>
      <div className="tds-toolbar justify-end">
        <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? <Spinner size="sm" /> : "Speichern"}</button>
      </div>
    </form>
  );
}
