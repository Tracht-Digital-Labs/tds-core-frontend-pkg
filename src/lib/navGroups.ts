/**
 * Collapsible nav groups: the headings of the rail and the drawer fold their
 * rows away. The choice is per device, like the rail's own collapse.
 *
 * NavList's inline script applies the stored state before the first paint and
 * reads the same key; keep the two in step. The row of the current page stays
 * visible in a closed group (CSS in NavList), so nobody loses their place.
 */
export const NAV_GROUPS_KEY = "tds-panel-nav-closed";

function closedGroups(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(NAV_GROUPS_KEY) ?? "[]");
    return new Set(Array.isArray(stored) ? stored.filter((key) => typeof key === "string") : []);
  } catch {
    return new Set();
  }
}

/** Both navs hold every group, so both copies follow. */
function apply(closed: ReadonlySet<string>): void {
  for (const group of document.querySelectorAll<HTMLElement>("[data-nav-group]")) {
    const shut = closed.has(group.dataset.navGroup ?? "");
    group.toggleAttribute("data-nav-closed", shut);
    group.querySelector("[data-nav-group-toggle]")?.setAttribute("aria-expanded", String(!shut));
  }
}

function onClick(event: MouseEvent): void {
  const toggle = (event.target as Element | null)?.closest?.("[data-nav-group-toggle]");
  const group = toggle?.closest<HTMLElement>("[data-nav-group]");
  if (!group) return;
  const key = group.dataset.navGroup ?? "";
  const closed = closedGroups();
  // The page is what the user sees; storage may be blocked or changed by another tab.
  if (group.hasAttribute("data-nav-closed")) closed.delete(key);
  else closed.add(key);
  apply(closed);
  try {
    localStorage.setItem(NAV_GROUPS_KEY, JSON.stringify([...closed]));
  } catch {
    // Private mode: the group still folds on this page.
  }
}

/** Safe to call on every navigation: the listener is registered once. */
export function initNavGroups(): void {
  apply(closedGroups());
  document.addEventListener("click", onClick);
}
