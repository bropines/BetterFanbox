import type { Platform } from './types';

export type * from './types';

let current: Platform | null = null;

/** Called once by the entry point (content script or userscript) before anything else. */
export function setPlatform(platform: Platform): void {
  current = platform;
}

export function getPlatform(): Platform {
  if (!current) throw new Error('[PFD] platform is not set');
  return current;
}

/** In-memory platform for tests and as a reference implementation. */
export function memoryPlatform(overrides: Partial<Platform> = {}): Platform {
  const data = new Map<string, unknown>();
  return {
    kind: 'test',
    storage: {
      get: async <T>(key: string) => (data.has(key) ? (structuredClone(data.get(key)) as T) : undefined),
      set: async (key, value) => void data.set(key, structuredClone(value)),
      remove: async (key) => void data.delete(key),
    },
    download: async () => ({ ok: true, bytes: 0 }),
    fetchBlob: async () => new Blob(),
    supportsFolders: true,
    notify: () => {},
    onOpenRequest: () => {},
    assetUrl: (path) => path,
    ...overrides,
  };
}
