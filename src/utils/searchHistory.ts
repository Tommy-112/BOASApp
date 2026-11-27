import { ActiveTab, AppMode } from '../types';

export interface SearchHistoryEntry {
  query: string;
  module: AppMode;
  tab: ActiveTab;
  tabLabel: string;
  timestamp: string;
}

export const MAX_SEARCH_HISTORY = 5;
export const SEARCH_HISTORY_EVENT = 'boas-ruth-search-history-updated';

export const TAB_LABELS: Record<ActiveTab, string> = {
  'dashboard': 'Dashboard',
  'penjadwalan-klien': 'Penjadwalan Klien',
  'daftar-konselor': 'Daftar Konselor',
  'calon-konselor': 'Calon Konselor',
  'laporan-sesi-konseling': 'Laporan Konseling',
  'formulir-klien': 'Formulir Klien',
  'arsip-boas': 'Arsip BOAS',
  'data-pengasuh': 'Data Pengasuh',
  'data-bayi': 'Data Bayi',
  'jadwal-pengasuh': 'Jadwal Pengasuh',
  'arsip-ruth': 'Arsip RUTH',
  'security-backup': 'Keamanan & Backup',
  'audit-logs': 'Audit Trail',
};

const BOAS_MODULE_TABS = new Set<ActiveTab>([
  'penjadwalan-klien',
  'daftar-konselor',
  'calon-konselor',
  'laporan-sesi-konseling',
  'formulir-klien',
  'arsip-boas',
]);

const RUTH_MODULE_TABS = new Set<ActiveTab>([
  'data-pengasuh',
  'data-bayi',
  'jadwal-pengasuh',
  'arsip-ruth',
]);

export function isBoasOrRuthTab(tab: ActiveTab): boolean {
  return tab === 'dashboard' || BOAS_MODULE_TABS.has(tab) || RUTH_MODULE_TABS.has(tab);
}

export function resolveModuleForTab(tab: ActiveTab, fallback: AppMode = 'BOAS'): AppMode {
  if (BOAS_MODULE_TABS.has(tab)) return 'BOAS';
  if (RUTH_MODULE_TABS.has(tab)) return 'RUTH';
  return fallback;
}

interface ActiveSearchContext {
  userKey: string;
  module: AppMode;
  tab: ActiveTab;
}

let activeSearchContext: ActiveSearchContext = {
  userKey: 'default',
  module: 'BOAS',
  tab: 'dashboard',
};

export function setActiveSearchContext(ctx: ActiveSearchContext): void {
  activeSearchContext = ctx;
}

export function getActiveSearchContext(): ActiveSearchContext {
  return activeSearchContext;
}

function getStorageKey(userKey?: string): string {
  const safeKey = (userKey || activeSearchContext.userKey || 'default')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .toLowerCase();
  return `boas_ruth_search_history_v1_${safeKey}`;
}

export function getSearchHistory(userKey?: string): SearchHistoryEntry[] {
  try {
    const raw = localStorage.getItem(getStorageKey(userKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SearchHistoryEntry =>
          Boolean(item && typeof item.query === 'string' && item.query.trim())
      )
      .slice(0, MAX_SEARCH_HISTORY);
  } catch {
    return [];
  }
}

export function recordSearchHistory(
  input: {
    query: string;
    module?: AppMode;
    tab?: ActiveTab;
    tabLabel?: string;
  },
  userKey?: string
): SearchHistoryEntry[] {
  const cleanQuery = input.query.trim();
  if (cleanQuery.length < 2) {
    return getSearchHistory(userKey);
  }

  const tab = input.tab || activeSearchContext.tab;
  const module = input.module || resolveModuleForTab(tab, activeSearchContext.module);
  const tabLabel = input.tabLabel || TAB_LABELS[tab] || 'Dashboard';

  const existing = getSearchHistory(userKey);
  const filtered = existing.filter(
    (entry) => entry.query.trim().toLowerCase() !== cleanQuery.toLowerCase()
  );

  const next: SearchHistoryEntry[] = [
    {
      query: cleanQuery,
      module,
      tab,
      tabLabel,
      timestamp: new Date().toISOString(),
    },
    ...filtered,
  ].slice(0, MAX_SEARCH_HISTORY);

  try {
    localStorage.setItem(getStorageKey(userKey), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(SEARCH_HISTORY_EVENT));
  } catch {
    // ignore storage errors
  }

  return next;
}

export function removeSearchHistoryItem(query: string, userKey?: string): SearchHistoryEntry[] {
  const clean = query.trim().toLowerCase();
  const next = getSearchHistory(userKey).filter(
    (entry) => entry.query.trim().toLowerCase() !== clean
  );

  try {
    localStorage.setItem(getStorageKey(userKey), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(SEARCH_HISTORY_EVENT));
  } catch {
    // ignore storage errors
  }

  return next;
}

export function clearSearchHistory(userKey?: string): void {
  try {
    localStorage.removeItem(getStorageKey(userKey));
    window.dispatchEvent(new CustomEvent(SEARCH_HISTORY_EVENT));
  } catch {
    // ignore storage errors
  }
}
