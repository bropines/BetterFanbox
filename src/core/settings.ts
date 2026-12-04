import { getPlatform } from '../platform';
import type { SettingValue } from './types';

/**
 * All settings live in one object under `pfd.settings` in platform storage (shared by every
 * fanbox.cc subdomain), keyed `mod.<id>.<key>`. Reads are synchronous from memory after
 * `loadSettings()`; writes are batched into one storage write.
 */

const STORAGE_KEY = 'pfd.settings';
const SAVE_DELAY = 300;

let values: Record<string, SettingValue> = {};
let loaded = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Map<string, Set<(value: SettingValue) => void>>();
const anyListeners = new Set<(key: string, value: SettingValue) => void>();

export async function loadSettings(): Promise<void> {
  const stored = await getPlatform().storage.get<Record<string, SettingValue>>(STORAGE_KEY);
  values = stored && typeof stored === 'object' ? stored : {};
  loaded = true;
}

export function settingsLoaded(): boolean {
  return loaded;
}

export function readRaw(key: string): SettingValue | undefined {
  return values[key];
}

function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    void getPlatform().storage.set(STORAGE_KEY, values);
  }, SAVE_DELAY);
}

/** Writes now instead of waiting for the batch (before the page may unload). */
export async function flushSettings(): Promise<void> {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  await getPlatform().storage.set(STORAGE_KEY, values);
}

export function writeRaw(key: string, value: SettingValue | undefined): void {
  const before = values[key];
  if (value === undefined) delete values[key];
  else values[key] = value;
  scheduleSave();
  if (JSON.stringify(before) === JSON.stringify(value)) return;
  const current = values[key];
  if (current === undefined) return;
  [...(listeners.get(key) ?? [])].forEach((fn) => fn(current));
  [...anyListeners].forEach((fn) => fn(key, current));
}

export function onRawChange(key: string, fn: (value: SettingValue) => void): () => void {
  let set = listeners.get(key);
  if (!set) listeners.set(key, (set = new Set()));
  set.add(fn);
  return () => set!.delete(fn);
}

export function onAnySettingChange(fn: (key: string, value: SettingValue) => void): () => void {
  anyListeners.add(fn);
  return () => anyListeners.delete(fn);
}

/** Everything, for export. */
export function exportSettings(): Record<string, SettingValue> {
  return structuredClone(values);
}

/** Replaces everything (import or reset) and notifies every key that changed. */
export function replaceSettings(next: Record<string, SettingValue>): void {
  const keys = new Set([...Object.keys(values), ...Object.keys(next)]);
  const before = values;
  values = structuredClone(next);
  scheduleSave();
  for (const key of keys) {
    if (JSON.stringify(before[key]) === JSON.stringify(values[key])) continue;
    const value = values[key];
    if (value === undefined) continue;
    [...(listeners.get(key) ?? [])].forEach((fn) => fn(value));
    [...anyListeners].forEach((fn) => fn(key, value));
  }
}

/** For tests. */
export function resetSettingsForTests(next: Record<string, SettingValue> = {}): void {
  values = next;
  loaded = true;
}
