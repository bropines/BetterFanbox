/** Minimal promise wrapper around one IndexedDB database with simple object stores. */

export interface StoreSpec {
  name: string;
  keyPath: string;
  indexes?: string[];
}

const req = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

export class Idb {
  private db: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly name: string,
    private readonly version: number,
    private readonly stores: StoreSpec[],
  ) {}

  private open(): Promise<IDBDatabase> {
    if (!this.db) {
      this.db = new Promise((resolve, reject) => {
        const request = indexedDB.open(this.name, this.version);
        request.onupgradeneeded = () => {
          const db = request.result;
          for (const spec of this.stores) {
            if (db.objectStoreNames.contains(spec.name)) continue;
            const store = db.createObjectStore(spec.name, { keyPath: spec.keyPath });
            spec.indexes?.forEach((index) => store.createIndex(index, index));
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      this.db.catch(() => (this.db = null));
    }
    return this.db;
  }

  async get<T>(store: string, key: IDBValidKey): Promise<T | undefined> {
    const db = await this.open();
    return req(db.transaction(store).objectStore(store).get(key)) as Promise<T | undefined>;
  }

  async put(store: string, value: unknown): Promise<void> {
    const db = await this.open();
    await req(db.transaction(store, 'readwrite').objectStore(store).put(value));
  }

  async delete(store: string, key: IDBValidKey): Promise<void> {
    const db = await this.open();
    await req(db.transaction(store, 'readwrite').objectStore(store).delete(key));
  }

  async all<T>(store: string): Promise<T[]> {
    const db = await this.open();
    return req(db.transaction(store).objectStore(store).getAll()) as Promise<T[]>;
  }

  async count(store: string): Promise<number> {
    const db = await this.open();
    return req(db.transaction(store).objectStore(store).count());
  }

  async clear(store: string): Promise<void> {
    const db = await this.open();
    await req(db.transaction(store, 'readwrite').objectStore(store).clear());
  }

  /** Deletes the `n` oldest records by an index. */
  async deleteOldest(store: string, index: string, n: number): Promise<void> {
    if (n <= 0) return;
    const db = await this.open();
    const tx = db.transaction(store, 'readwrite');
    const cursorRequest = tx.objectStore(store).index(index).openCursor();
    let left = n;
    await new Promise<void>((resolve, reject) => {
      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor || left-- <= 0) return resolve();
        cursor.delete();
        cursor.continue();
      };
      cursorRequest.onerror = () => reject(cursorRequest.error);
    });
  }
}
