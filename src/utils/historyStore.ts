import type { HistoryEntry, Verdict } from '../shared/types.ts';

const HISTORY_KEY = 'thaga_check_optin_history_v1';
const OPT_IN_KEY = 'thaga_check_optin_enabled_v1';
const MAX_HISTORY_ITEMS = 25;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function loadOptInPreference(storage: StorageLike): boolean {
  try {
    return storage.getItem(OPT_IN_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setOptInPreference(storage: StorageLike, enabled: boolean): void {
  try {
    if (enabled) {
      storage.setItem(OPT_IN_KEY, 'true');
    } else {
      storage.removeItem(OPT_IN_KEY);
      storage.removeItem(HISTORY_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors cleanly
  }
}

export function loadHistoryEntries(storage: StorageLike): HistoryEntry[] {
  try {
    const raw = storage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is HistoryEntry =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as HistoryEntry).id === 'string' &&
          typeof (item as HistoryEntry).verdict === 'string' &&
          typeof (item as HistoryEntry).scamScore === 'number' &&
          typeof (item as HistoryEntry).timestamp === 'string'
      )
      .map((item) => ({
        id: item.id,
        verdict: item.verdict,
        scamScore: Math.max(0, Math.min(100, Math.round(item.scamScore))),
        timestamp: item.timestamp,
      }));
  } catch {
    return [];
  }
}

export function saveHistoryEntry(
  storage: StorageLike,
  optIn: boolean,
  entry: { verdict: Verdict; scamScore: number }
): HistoryEntry[] {
  if (!optIn) {
    return [];
  }

  const sanitized: HistoryEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    verdict: entry.verdict,
    scamScore: Math.max(0, Math.min(100, Math.round(entry.scamScore))),
    timestamp: new Date().toISOString(),
  };

  const current = loadHistoryEntries(storage);
  const next = [sanitized, ...current].slice(0, MAX_HISTORY_ITEMS);
  try {
    storage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors cleanly
  }
  return next;
}

export function clearAllClientData(storage: StorageLike): void {
  try {
    storage.removeItem(HISTORY_KEY);
    storage.removeItem(OPT_IN_KEY);
  } catch {
    // Ignore storage errors cleanly
  }
}
