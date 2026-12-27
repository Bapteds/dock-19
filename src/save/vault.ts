/**
 * Le coffre : copies de sécurité et emplacements secondaires, dans IndexedDB, qui n'a pas les 5 Mo de `localStorage`. Si le navigateur ne le
 * permet pas, tout reste dans `localStorage`, comme avant la version 7.
 */
const BASE = 'clan', TABLE = 'parties';
/** Au-delà, IndexedDB ne répondra pas : navigation privée de certains navigateurs. En millisecondes. */
const PATIENCE = 2000;

export interface Vault {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  drop(key: string): Promise<void>;
  keys(): Promise<string[]>;
}
/** Les clés du jeu dans `localStorage`, avec le même contrat. */
const local: Vault = {
  async get(key) { return localStorage.getItem(key); },
  async set(key, value) { localStorage.setItem(key, value); },
  async drop(key) { localStorage.removeItem(key); },
  async keys() { return Object.keys(localStorage); },
};
function over(base: IDBDatabase): Vault {
  const ask = <T>(mode: IDBTransactionMode, make: (table: IDBObjectStore) => IDBRequest<T>): Promise<T> => new Promise((yes, no) => {
    // `strict` : fini veut dire écrit sur le disque, même si la machine s'éteint juste après.
    const move = base.transaction(TABLE, mode, { durability: mode === 'readwrite' ? 'strict' : 'default' }), request = make(move.objectStore(TABLE));
    // Une écriture n'est sûre qu'une fois la transaction finie.
    move.oncomplete = () => yes(request.result);
    move.onabort = move.onerror = () => no(move.error ?? request.error);
  });
  return {
    get: async (key) => (await ask('readonly', (t) => t.get(key)) as string | undefined) ?? null,
    set: async (key, value) => { await ask('readwrite', (t) => t.put(value, key)); },
    drop: async (key) => { await ask('readwrite', (t) => t.delete(key)); },
    keys: async () => (await ask('readonly', (t) => t.getAllKeys())).map(String),
  };
}
let opened: Promise<Vault> | null = null;
export function openVault(): Promise<Vault> {
  return (opened ??= new Promise<Vault>((yes) => {
    const no = () => yes(local);
    try {
      if (typeof indexedDB === 'undefined') return no();
      const request = indexedDB.open(BASE, 1);
      setTimeout(no, PATIENCE);
      request.onupgradeneeded = () => { request.result.createObjectStore(TABLE); };
      request.onerror = request.onblocked = no;
      request.onsuccess = () => {
        const base = request.result;
        // Une version plus récente du jeu veut changer la base : on lui laisse la place.
        base.onversionchange = () => base.close();
        yes(over(base));
      };
    } catch { no(); }
  }));
}
/** Vrai si le coffre est `localStorage` lui-même. */
export const isLocal = (v: Vault): boolean => v === local;
