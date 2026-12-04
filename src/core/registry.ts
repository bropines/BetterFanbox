import { addKitStyles } from '../ui/kit/root';
import { onRawChange, readRaw, writeRaw } from './settings';
import type { ModuleContext, PageInfo, PfdModule, RegistryEvent, SettingDef, SettingValue } from './types';

interface ModuleRecord {
  def: PfdModule;
  setupDone: boolean;
  mounted: boolean;
  ctx: ModuleContext | null;
  cleanups: Array<() => void>;
}

const records = new Map<string, ModuleRecord>();
const registryListeners = new Set<(event: RegistryEvent) => void>();
let currentPage: PageInfo | null = null;

export const settingKey = (id: string, key: string) => `mod.${id}.${key}`;

function emit(event: RegistryEvent): void {
  [...registryListeners].forEach((fn) => {
    try {
      fn(event);
    } catch (error) {
      console.error('[PFD] registry listener failed:', error);
    }
  });
}

export function onRegistryChange(fn: (event: RegistryEvent) => void): () => void {
  registryListeners.add(fn);
  return () => registryListeners.delete(fn);
}

export function registerModule(def: PfdModule): void {
  if (records.has(def.id)) throw new Error(`[PFD] module "${def.id}" registered twice`);
  records.set(def.id, { def, setupDone: false, mounted: false, ctx: null, cleanups: [] });
}

export function getModules(): readonly PfdModule[] {
  return Array.from(records.values(), (r) => r.def);
}

export function getModule(id: string): PfdModule | undefined {
  return records.get(id)?.def;
}

function findDef(id: string, key: string): SettingDef | undefined {
  return records.get(id)?.def.settings?.find((s) => s.key === key);
}

function coerce(def: SettingDef, value: unknown): SettingValue {
  switch (def.type) {
    case 'boolean':
      return typeof value === 'boolean' ? value : Boolean(def.default);
    case 'number': {
      let n = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(n)) n = def.default as number;
      if (def.min !== undefined) n = Math.max(def.min, n);
      if (def.max !== undefined) n = Math.min(def.max, n);
      return n;
    }
    case 'select':
      return def.options?.some((o) => o.value === value) ? (value as string) : (def.default as string);
    case 'list':
      return Array.isArray(value) ? value.map(String).filter(Boolean) : (def.default as string[]);
    case 'color':
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : String(def.default);
    case 'date':
    case 'text':
    case 'code':
    case 'template':
      return typeof value === 'string' ? value : String(def.default);
  }
}

/** A module setting, coerced by its definition (number clamped to min/max, unknown option → default). */
export function getModuleSetting<T extends SettingValue = SettingValue>(id: string, key: string): T {
  const def = findDef(id, key);
  const raw = readRaw(settingKey(id, key));
  if (!def) return raw as T;
  return (raw === undefined ? def.default : coerce(def, raw)) as T;
}

export function setModuleSetting(id: string, key: string, value: SettingValue): void {
  const def = findDef(id, key);
  const next = def ? coerce(def, value) : value;
  writeRaw(settingKey(id, key), next);
  emit({ type: 'setting', id, key, value: next });
}

export function isModuleEnabled(id: string): boolean {
  const record = records.get(id);
  if (!record) return false;
  if (record.def.locked) return true;
  const raw = readRaw(settingKey(id, 'enabled'));
  const own = typeof raw === 'boolean' ? raw : record.def.defaultEnabled !== false;
  return own && (record.def.requires ?? []).every(isModuleEnabled);
}

export function setModuleEnabled(id: string, on: boolean): void {
  const record = records.get(id);
  if (!record || record.def.locked) return;
  writeRaw(settingKey(id, 'enabled'), on);
  emit({ type: on ? 'enabled' : 'disabled', id });
  syncModules();
}

function matches(def: PfdModule, page: PageInfo): boolean {
  return def.pages === 'any' || def.pages.includes(page.kind);
}

function makeContext(record: ModuleRecord, page: PageInfo): ModuleContext {
  const id = record.def.id;
  return {
    id,
    page,
    settings: {
      get: <T extends SettingValue>(key: string) => getModuleSetting<T>(id, key),
      set: (key, value) => setModuleSetting(id, key, value),
      onChange: (key, fn) => {
        const off = onRawChange(settingKey(id, key), () => fn(getModuleSetting(id, key)));
        record.cleanups.push(off);
        return off;
      },
    },
    onCleanup: (fn) => void record.cleanups.push(fn),
  };
}

function run(record: ModuleRecord, phase: 'setup' | 'mount' | 'update' | 'unmount'): void {
  const fn = record.def[phase];
  if (!fn || !record.ctx) return;
  try {
    fn.call(record.def, record.ctx);
  } catch (error) {
    console.error(`[PFD:${record.def.id}] ${phase} failed:`, error);
  }
}

function mount(record: ModuleRecord, page: PageInfo): void {
  record.ctx = makeContext(record, page);
  if (record.def.styles) addKitStyles(`pfd-mod-${record.def.id}`, record.def.styles);
  if (!record.setupDone) {
    record.setupDone = true;
    run(record, 'setup');
  }
  run(record, 'mount');
  record.mounted = true;
  emit({ type: 'mounted', id: record.def.id });
}

function unmount(record: ModuleRecord): void {
  if (!record.mounted) return;
  run(record, 'unmount');
  record.cleanups.splice(0).forEach((fn) => {
    try {
      fn();
    } catch (error) {
      console.error(`[PFD:${record.def.id}] cleanup failed:`, error);
    }
  });
  record.mounted = false;
  record.ctx = null;
  emit({ type: 'unmounted', id: record.def.id });
}

/** Mounts what should run on the current page and unmounts the rest. */
export function syncModules(page: PageInfo | null = currentPage): void {
  if (!page) return;
  const changed = currentPage?.url !== page.url;
  currentPage = page;
  for (const record of records.values()) {
    const want = isModuleEnabled(record.def.id) && matches(record.def, page);
    if (record.mounted && (!want || (changed && record.def.pages !== 'any'))) unmount(record);
    if (want && !record.mounted) mount(record, page);
    else if (want && record.ctx) record.ctx.page = page;
  }
}

export function updateModules(): void {
  for (const record of records.values()) if (record.mounted) run(record, 'update');
}

export function getCurrentPage(): PageInfo | null {
  return currentPage;
}

/** For tests. */
export function resetRegistryForTests(): void {
  for (const record of records.values()) unmount(record);
  records.clear();
  currentPage = null;
}
