import { useCallback, useEffect, useMemo, useState } from "react";
import { describeFailure, FormAlert, Spinner, toast } from "@tracht-digital-labs/tds-shared/components";
import { API_BASE, frontendFetch } from "../lib/auth";
import { showTime } from "../lib/schedule";

type Area = "seo" | "geo" | "aeo";
interface Issue {
  area: Area;
  level: "error" | "warn" | "hint";
  text: string;
}
interface Site {
  origin: string;
  name: string;
  indexnowKey: string;
  readAt: number | null;
  submittedAt: number | null;
  submitError: string | null;
  issues: Issue[];
}
interface Page {
  id: number;
  origin: string;
  url: string;
  title: string;
  checkedAt: number | null;
  scores: Record<Area, number> | null;
  issues: Issue[];
}

const ENDPOINT = `${API_BASE}/admin/seo`;
const AREAS: [Area, string, string][] = [
  ["seo", "SEO", "gefunden werden in Suchmaschinen"],
  ["geo", "GEO", "als Quelle dienen in KI-Antworten"],
  ["aeo", "AEO", "Fragen direkt beantworten"],
];
const AREA_LABEL: Record<Area, string> = { seo: "SEO", geo: "GEO", aeo: "AEO" };
const LEVEL_LABEL = { error: "Fehler", warn: "Verbessern", hint: "Tipp" } as const;
const LEVEL_BADGE = { error: "status-pill status-pill--danger", warn: "status-pill status-pill--warning", hint: "status-pill status-pill--muted" } as const;
const SHOWN = 30;

const average = (pages: Page[], area: Area): number | null => {
  const scores = pages.flatMap((p) => (p.scores ? [p.scores[area]] : []));
  return scores.length === 0 ? null : Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
};
const worst = (p: Page) => (p.scores ? p.scores.seo + p.scores.geo + p.scores.aeo : 301);

/**
 * *Sichtbarkeit*: how well search engines (SEO), AI answers (GEO) and answer
 * boxes (AEO) can use the public pages. The backend checks and reports by
 * itself; this page shows the result and what to improve.
 */
export default function SeoOverview() {
  const [data, setData] = useState<{ sites: Site[]; pages: Page[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [area, setArea] = useState<Area | "">("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(SHOWN);
  const [settings, setSettings] = useState(false);

  const load = useCallback(async () => {
    const res = await frontendFetch(ENDPOINT).catch(() => null);
    if (!res?.ok) {
      setError(describeFailure(res, "Sichtbarkeit konnte nicht geladen werden", { adminOnly: true }));
      return;
    }
    setData((await res.json()) as { sites: Site[]; pages: Page[] });
  }, []);
  useEffect(() => void load(), [load]);

  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.pages ?? [])
      .filter((p) => (origin === "" || p.origin === origin) && (q === "" || `${p.title} ${p.url}`.toLowerCase().includes(q)))
      .map((p) => (area === "" ? p : { ...p, issues: p.issues.filter((i) => i.area === area) }))
      .filter((p) => area === "" || p.issues.length > 0)
      .sort((a, b) => (area === "" ? worst(a) - worst(b) : (a.scores?.[area] ?? 101) - (b.scores?.[area] ?? 101)));
  }, [data, origin, area, query]);

  if (error) return <FormAlert message={error} />;
  if (!data) return <Spinner />;
  const name = (o: string) => data.sites.find((s) => s.origin === o)?.name ?? o;

  return (
    <div className="tds-stack">
      <div className="tds-toolbar justify-end">
        <button type="button" className="btn btn-ghost" aria-expanded={settings} onClick={() => setSettings((s) => !s)}>
          Websites verwalten
        </button>
      </div>
      {settings ? <Sites sites={data.sites} onClose={() => setSettings(false)} onSaved={load} /> : null}

      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.sites.map((site) => {
          const pages = data.pages.filter((p) => p.origin === site.origin);
          const open = pages.filter((p) => p.checkedAt === null).length;
          return (
            <li key={site.origin} className="tds-card tds-stack">
              <div>
                <h2 className="font-semibold">{site.name}</h2>
                <p className="marginalia break-all">{site.origin.replace("https://", "")}</p>
              </div>
              <dl className="grid grid-cols-3 gap-2">
                {AREAS.map(([key, label, meaning]) => (
                  <div key={key} title={meaning}>
                    <dt className="marginalia">{label}</dt>
                    <dd className="text-2xl font-semibold">{average(pages, key) ?? "–"}</dd>
                  </div>
                ))}
              </dl>
              <p className="marginalia">
                {site.readAt === null ? "Noch nicht geprüft." : `${pages.length === 1 ? "1 Seite" : `${pages.length} Seiten`}${open > 0 ? `, ${open} noch ungeprüft` : ""}.`}{" "}
                {site.indexnowKey === ""
                  ? "Änderungen werden nicht an Suchmaschinen gemeldet."
                  : site.submittedAt === null
                    ? "Änderungen werden automatisch gemeldet, bisher gab es keine."
                    : `Zuletzt an Suchmaschinen gemeldet: ${showTime(site.submittedAt)}.`}
              </p>
              {site.submitError ? <p className="text-sm" style={{ color: "var(--color-danger)" }}>Meldung fehlgeschlagen: {site.submitError}</p> : null}
              <Issues issues={site.issues} />
            </li>
          );
        })}
      </ul>
      {data.sites.length === 0 ? <p className="tds-empty">Noch keine Website eingetragen.</p> : null}

      <h2 className="text-lg font-semibold">Seiten</h2>
      <p className="marginalia">
        {AREAS.map(([, label, meaning]) => `${label}: ${meaning}`).join(" · ")}. 100 ist der beste Wert, die schwächsten Seiten stehen oben.
      </p>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="block">
          <span className="text-sm font-semibold">Suche</span>
          <input className="field-boxed" type="search" value={query} placeholder="Titel oder Adresse" onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Website</span>
          <select className="field-boxed" value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="">Alle</option>
            {data.sites.map((s) => <option key={s.origin} value={s.origin}>{s.name}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Hinweise</span>
          <select className="field-boxed" value={area} onChange={(e) => setArea(e.target.value as Area | "")}>
            <option value="">Alle Seiten</option>
            {AREAS.map(([key, label]) => <option key={key} value={key}>Nur mit {label}-Hinweisen</option>)}
          </select>
        </label>
      </div>
      {found.length === 0 ? <p className="tds-empty">Keine Seite passt dazu.</p> : null}
      <ul className="tds-list">
        {found.slice(0, limit).map((page) => (
          <PageRow key={page.id} page={page} site={name(page.origin)} onChecked={load} />
        ))}
      </ul>
      {found.length > limit ? (
        <button type="button" className="btn btn-ghost self-center" onClick={() => setLimit((l) => l + SHOWN)}>
          Weitere anzeigen ({found.length - limit})
        </button>
      ) : null}
    </div>
  );
}

function Issues({ issues }: { issues: Issue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="tds-stack">
      {issues.map((issue) => (
        <li key={issue.area + issue.text} className="text-sm">
          <span className={LEVEL_BADGE[issue.level]}>{AREA_LABEL[issue.area]}: {LEVEL_LABEL[issue.level]}</span> {issue.text}
        </li>
      ))}
    </ul>
  );
}

function PageRow({ page, site, onChecked }: { page: Page; site: string; onChecked: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const title = page.title || page.url.replace("https://", "");

  const check = async () => {
    setBusy(true);
    const res = await frontendFetch(`${ENDPOINT}/pages/${page.id}/check`, { method: "POST" }).catch(() => null);
    if (res?.ok) toast.success("Seite geprüft.");
    else toast.danger(describeFailure(res, "Prüfung fehlgeschlagen", { adminOnly: true }));
    await onChecked();
    setBusy(false);
  };

  return (
    <li className="tds-list__row flex-wrap">
      <div className="min-w-0 flex-1 basis-72">
        <p className="font-semibold break-words">{title}</p>
        <p className="marginalia break-all">{site} · {new URL(page.url).pathname}</p>
        {page.scores ? (
          <p className="marginalia">{AREAS.map(([key, label]) => `${label} ${page.scores![key]}`).join(" · ")}</p>
        ) : (
          <p className="marginalia">Noch nicht geprüft.</p>
        )}
        {page.issues.length > 0 ? (
          <details>
            <summary>{page.issues.length === 1 ? "1 Hinweis" : `${page.issues.length} Hinweise`}</summary>
            <Issues issues={page.issues} />
          </details>
        ) : null}
      </div>
      <div className="tds-toolbar ml-auto">
        <a className="btn btn-ghost" href={page.url} target="_blank" rel="noopener" aria-label={`${title}: Ansehen (neuer Tab)`}>Ansehen</a>
        <button type="button" className="btn btn-ghost" aria-label={`${title}: Jetzt prüfen`} disabled={busy} onClick={() => void check()}>
          {busy ? <Spinner size="sm" /> : "Jetzt prüfen"}
        </button>
      </div>
    </li>
  );
}

type SiteDraft = Pick<Site, "origin" | "name" | "indexnowKey">;

function Sites({ sites, onClose, onSaved }: { sites: Site[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [drafts, setDrafts] = useState<SiteDraft[]>(() => sites.map(({ origin, name, indexnowKey }) => ({ origin, name, indexnowKey })));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (i: number, patch: Partial<SiteDraft>) => setDrafts((d) => d.map((s, j) => (i === j ? { ...s, ...patch } : s)));

  const save = async () => {
    setBusy(true);
    const res = await frontendFetch(`${ENDPOINT}/sites`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sites: drafts }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      const said = (await res?.json().catch(() => null)) as { error?: string } | null | undefined;
      setError(res?.status === 422 && said?.error ? said.error : describeFailure(res, "Nicht gespeichert", { adminOnly: true }));
      return;
    }
    toast.success("Websites gespeichert.");
    await onSaved();
    onClose();
  };

  return (
    <form className="tds-card tds-stack" aria-label="Websites verwalten" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <p className="marginalia">
        Mit einem IndexNow-Schlüssel meldet das Backend neue und geänderte Seiten automatisch an Bing und weitere Suchmaschinen. Der
        Schlüssel ist nicht geheim, er liegt als Textdatei auf der Website.
      </p>
      <FormAlert message={error} />
      {drafts.map((site, i) => (
        <fieldset key={i} className="grid gap-4 md:grid-cols-[1fr_2fr_2fr_auto] items-end">
          <legend className="sr-only">Website {i + 1}</legend>
          <label className="block">
            <span className="text-sm font-semibold">Name</span>
            <input className="field-boxed" required maxLength={100} value={site.name} onChange={(e) => set(i, { name: e.target.value })} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Adresse</span>
            <input className="field-boxed" type="url" required placeholder="https://" value={site.origin} onChange={(e) => set(i, { origin: e.target.value })} />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">IndexNow-Schlüssel (optional)</span>
            <input className="field-boxed" spellCheck={false} value={site.indexnowKey} onChange={(e) => set(i, { indexnowKey: e.target.value })} />
          </label>
          <button type="button" className="btn btn-danger" aria-label={`${site.name || "Website"} entfernen`} onClick={() => setDrafts((d) => d.filter((_, j) => j !== i))}>
            Entfernen
          </button>
        </fieldset>
      ))}
      <div className="tds-toolbar justify-end">
        <button type="button" className="btn btn-ghost mr-auto" onClick={() => setDrafts((d) => [...d, { origin: "", name: "", indexnowKey: "" }])}>
          Website hinzufügen
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? <Spinner size="sm" /> : "Speichern"}</button>
      </div>
    </form>
  );
}
