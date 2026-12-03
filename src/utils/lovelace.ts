import type { HomeAssistant, LovelaceDashboardConfig, LovelaceViewConfig } from '../types/ha';

/**
 * Dashboard configs for the view layout, shared by every card on the page.
 *
 * Each dashboard is fetched once (`lovelace/config`) and refetched when HA fires
 * `lovelace_updated` for it (the dashboard was saved), so cards created later - e.g. on switching
 * view - render straight from the cache and edits show up live.
 */

/** `lovelace/config` uses null for the default dashboard (panel `lovelace`). */
export type DashboardUrlPath = string | null;

/** Called after every load attempt; read `cachedDashboard()` / `dashboardError()` then. */
type Listener = () => void;

interface Entry {
  config?: LovelaceDashboardConfig;
  error?: string;
  loading?: Promise<void>;
  listeners: Set<Listener>;
}

const dashboards = new Map<string, Entry>();
let eventSubscription: Promise<unknown> | undefined;

const keyOf = (urlPath: DashboardUrlPath) => urlPath ?? '';

const entryFor = (urlPath: DashboardUrlPath): Entry => {
  const key = keyOf(urlPath);
  let entry = dashboards.get(key);
  if (!entry) {
    entry = { listeners: new Set() };
    dashboards.set(key, entry);
  }
  return entry;
};

/**
 * The dashboard to read views from: the configured one, else the one being shown. Accepts a url
 * path with or without a leading slash (`view-assist`, `/view-assist`).
 */
export function dashboardUrlPath(
  dashboard: string | undefined,
  hass: HomeAssistant | undefined,
): DashboardUrlPath {
  const path = (dashboard?.trim() || hass?.panelUrl || '').replace(/^\/+|\/+$/g, '');
  return !path || path === 'lovelace' ? null : path;
}

export function cachedDashboard(urlPath: DashboardUrlPath): LovelaceDashboardConfig | undefined {
  return dashboards.get(keyOf(urlPath))?.config;
}

export function dashboardError(urlPath: DashboardUrlPath): string | undefined {
  return dashboards.get(keyOf(urlPath))?.error;
}

/** Fetch (or refetch) a dashboard and tell its listeners. */
export function loadDashboard(hass: HomeAssistant, urlPath: DashboardUrlPath): Promise<void> {
  const entry = entryFor(urlPath);
  entry.loading ??= hass
    .callWS<LovelaceDashboardConfig>({ type: 'lovelace/config', url_path: urlPath, force: false })
    .then(
      (config) => {
        entry.config = config;
        entry.error = undefined;
      },
      (err: unknown) => {
        entry.error =
          err instanceof Error
            ? err.message
            : String((err as { message?: unknown })?.message ?? err);
      },
    )
    .finally(() => {
      entry.loading = undefined;
      entry.listeners.forEach((listener) => listener());
    });
  return entry.loading;
}

/**
 * Keep `listener` informed about a dashboard: it's called after each load or reload (including
 * failed ones). Loads the dashboard if it isn't cached; read the current value from
 * `cachedDashboard()` / `dashboardError()`.
 */
export function subscribeDashboard(
  hass: HomeAssistant,
  urlPath: DashboardUrlPath,
  listener: Listener,
): () => void {
  const entry = entryFor(urlPath);
  entry.listeners.add(listener);
  // A failed load is retried by the next subscriber (e.g. HA was still starting).
  if (!entry.config && !entry.loading) void loadDashboard(hass, urlPath);
  // One subscription for the page's life: it also invalidates cached dashboards nobody is showing
  // right now, so a card created later never renders a stale config.
  eventSubscription ??= hass.connection
    .subscribeEvents<{ data?: { url_path?: string | null } }>((event) => {
      const urlPath = event.data?.url_path ?? null;
      const changed = dashboards.get(keyOf(urlPath));
      if (changed?.listeners.size) void loadDashboard(hass, urlPath);
      else if (changed) dashboards.delete(keyOf(urlPath));
    }, 'lovelace_updated')
    .catch(() => undefined);

  return () => entry.listeners.delete(listener);
}

/** For tests. */
export function clearDashboardCache(): void {
  dashboards.clear();
  eventSubscription = undefined;
}

/** The identifier stored in config for a view: its path, else its position. */
export const viewId = (view: LovelaceViewConfig, index: number): string =>
  view.path || String(index);

/** Find a view by path (as in its URL), else by position. */
export function findView(
  config: LovelaceDashboardConfig | undefined,
  id: string | undefined,
): LovelaceViewConfig | undefined {
  const views = config?.views ?? [];
  if (!id) return undefined;
  const target = id.replace(/^\/+/, '').split('/').pop()!;
  return (
    views.find((view) => view.path === target) ??
    (/^\d+$/.test(target) ? views[Number(target)] : undefined)
  );
}
