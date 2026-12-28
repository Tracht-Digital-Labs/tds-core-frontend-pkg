/**
 * The Einstellungen page's sections as data: the base-service ones the host
 * renders itself, plus whatever the extensions contribute.
 *
 * One list for the page, its section index and the quick search, so a
 * section's title is written once. The page still renders the base sections'
 * islands itself (Astro cannot hydrate a component named by a string).
 */
import { FRONTEND_TARGET } from "../config/target";

export interface SettingsSectionInfo {
  /** Anchor id suffix: `#settings-<id>`. */
  id: string;
  label: string;
  /** Present on extension sections that declare one; otherwise platform-admin only. */
  permission?: string | undefined;
}

/**
 * Admin-product only: SMTP, Stripe, CORS and the sitemap configure the
 * platform. Order is the page order.
 */
export const BASE_SETTINGS: readonly SettingsSectionInfo[] =
  FRONTEND_TARGET === "admin"
    ? [
        { id: "mail", label: "E-Mail (SMTP)" },
        { id: "mail-templates", label: "E-Mail-Vorlagen" },
        { id: "stripe", label: "Zahlungen (Stripe)" },
        { id: "cors", label: "CORS / Freigegebene Origins" },
        { id: "sitemap", label: "Suchmaschinen (Sitemap)" },
      ]
    : [];

/** Every section in page order: base first, then the extensions'. */
export function settingsSections(
  extensions: readonly { id: string; label: string; permission?: string | undefined }[],
): SettingsSectionInfo[] {
  return [
    ...BASE_SETTINGS,
    ...extensions.map((s) => ({ id: s.id, label: s.label, permission: s.permission })),
  ];
}

/** The index's headings, in display order. */
const GROUPS = [
  { id: "communication", label: "Kommunikation" },
  { id: "content", label: "Website und Inhalte" },
  { id: "sales", label: "Verkauf und Abrechnung" },
  { id: "platform", label: "Technik und Zugänge" },
  { id: "other", label: "Weitere" },
] as const;

type GroupId = (typeof GROUPS)[number]["id"];

/**
 * Which heading a section stands under. A section nobody assigned lands under
 * "Weitere", so a new extension shows up without a change here.
 */
const GROUP_OF: Readonly<Record<string, GroupId>> = {
  mail: "communication",
  "mail-templates": "communication",
  "support-tickets": "communication",
  "live-chat-cta": "communication",
  "blog-cms": "content",
  "website-cms": "content",
  opensource: "content",
  tools: "content",
  cards: "content",
  sitemap: "content",
  stripe: "sales",
  billing: "sales",
  lexware: "sales",
  shop: "sales",
  referrals: "sales",
  cors: "platform",
  analytics: "platform",
  ai: "platform",
};

export interface SettingsGroup<T extends SettingsSectionInfo> {
  id: GroupId;
  label: string;
  sections: T[];
}

/** The sections under their headings; a heading without sections is left out. */
export function groupSections<T extends SettingsSectionInfo>(sections: readonly T[]): SettingsGroup<T>[] {
  return GROUPS.map((group) => ({
    ...group,
    sections: sections.filter((s) => (Object.hasOwn(GROUP_OF, s.id) ? GROUP_OF[s.id] : "other") === group.id),
  })).filter((group) => group.sections.length > 0);
}

/** `#settings-<id>` → `<id>`, or null for any other hash. */
export function sectionFromHash(hash: string): string | null {
  return /^#settings-([a-z0-9-]+)$/.exec(hash)?.[1] ?? null;
}

/**
 * The one section to show: the one the address names if this account may see
 * it, else the one already open, else the first.
 */
export function activeSection(hash: string, visible: readonly string[], current: string | null): string | null {
  const wanted = sectionFromHash(hash);
  if (wanted !== null && visible.includes(wanted)) return wanted;
  if (current !== null && visible.includes(current)) return current;
  return visible[0] ?? null;
}

/**
 * The reveal attributes a section (and anything pointing at it) carries: a
 * section without `permission` is platform-admin only.
 */
export function sectionReveal(section: SettingsSectionInfo): {
  revealFor?: "platform-admin";
  permission?: string;
} {
  return section.permission ? { permission: section.permission } : { revealFor: "platform-admin" };
}
