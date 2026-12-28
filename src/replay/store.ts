/** Replays in IndexedDB: the last five runs, plus the best run in each park. Falls back to memory. */
import type { ReplayData } from './replay';

export class ReplayStore {
  private db: IDBDatabase | null = null; private mem = new Map<string, ReplayData>(); private ready: Promise<void>;
  constructor() {
    this.ready = new Promise((done) => {
      try { const r = indexedDB.open('peakline', 1); r.onupgradeneeded = () => r.result.createObjectStore('replays', { keyPath: 'id' }); r.onsuccess = () => { this.db = r.result; done(); }; r.onerror = () => done(); r.onblocked = () => done(); } catch { done(); }
    });
  }
  private run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
    return this.ready.then(() => new Promise((done) => { if (!this.db) { done(undefined); return; } try { const t = this.db.transaction('replays', mode), q = f(t.objectStore('replays')); q.onsuccess = () => done(q.result); q.onerror = () => done(undefined); t.onabort = () => done(undefined); } catch { done(undefined); } }));
  }
  async put(d: ReplayData): Promise<void> { this.mem.set(d.id, d); await this.run('readwrite', (s) => s.put(d)); }
  async get(id: string): Promise<ReplayData | undefined> { return (await this.run<ReplayData>('readonly', (s) => s.get(id))) ?? this.mem.get(id); }
  async all(): Promise<ReplayData[]> { const l = (await this.run<ReplayData[]>('readonly', (s) => s.getAll())) ?? []; const m = new Map(l.map((d) => [d.id, d])); for (const [k, v] of this.mem) if (!m.has(k)) m.set(k, v); return [...m.values()]; }
  async drop(id: string): Promise<void> { this.mem.delete(id); await this.run('readwrite', (s) => s.delete(id)); }
  /** Save a finished run and trim the recent list to five. */
  async addRecent(d: ReplayData): Promise<void> {
    await this.put({ ...d, id: `run-${d.date}` });
    const old = (await this.all()).filter((x) => x.id.startsWith('run-')).sort((a, b) => b.date - a.date).slice(5);
    for (const o of old) await this.drop(o.id);
  }
}
export const bestId = (park: string, discipline: string): string => `best-${park}-${discipline}`;
