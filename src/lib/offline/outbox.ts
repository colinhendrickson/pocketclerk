import type { CompleteOrderInput } from "@/lib/validate";

/**
 * The orders a cart iPad has taken but not yet confirmed saved. Each is written
 * here BEFORE any network call (write-ahead), so a dropped connection, a
 * reload or a dead battery cannot lose a sale. The order id doubles as the
 * idempotency key: the server records an id once, so retrying is always safe.
 * See docs/adr/0017-offline-order-queue.md.
 */

export type OutboxState =
  /** Waiting to be sent, or being retried. */
  | "pending"
  /** Needs a person: the server refused it, or saved it at a different total. */
  | "attention";

export interface OutboxSummary {
  teacherName: string;
  itemCount: number;
  /** What the cart computed and the student acted on. The server's total wins; a difference is flagged. */
  totalCents: number;
  changeCents: number | null;
  paymentMethod: "cash" | "card";
}

export interface OutboxEntry {
  /** The order id. Also the idempotency key. */
  id: string;
  /** The shift the sale belongs to, fixed at sale time so a later register switch cannot move it. */
  shiftId: string;
  order: CompleteOrderInput;
  summary: OutboxSummary;
  createdAt: number;
  /** Failed send attempts so far. Drives the backoff. */
  attempts: number;
  nextAttemptAt: number;
  state: OutboxState;
  /** Machine-readable reason, set with `attention`. */
  reason?: AttentionReason;
  /** The total the server recorded, set with `total_differs`. */
  serverTotalCents?: number;
}

export type AttentionReason =
  | "no_shift"
  | "invalid"
  | "insufficient"
  | "unknown_item"
  | "card_disabled"
  | "not_paired"
  | "total_differs";

/** Reasons the server can give for refusing an order outright. */
export type RejectReason = Exclude<AttentionReason, "total_differs">;

/** Where entries live. The browser build uses IndexedDB; tests use memory. */
export interface OutboxStore {
  all(): Promise<OutboxEntry[]>;
  put(entry: OutboxEntry): Promise<void>;
  remove(id: string): Promise<void>;
}

export function memoryStore(initial: OutboxEntry[] = []): OutboxStore {
  const rows = new Map(initial.map((entry) => [entry.id, entry]));
  return {
    all: async () => [...rows.values()].map((entry) => structuredClone(entry)),
    put: async (entry) => void rows.set(entry.id, structuredClone(entry)),
    remove: async (id) => void rows.delete(id),
  };
}

const DB_NAME = "pocketclerk-outbox";
const STORE = "orders";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** IndexedDB-backed store. Rejects if the browser has no usable IndexedDB. */
export async function indexedDbStore(): Promise<OutboxStore> {
  const opening = indexedDB.open(DB_NAME, 1);
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore(STORE, { keyPath: "id" });
  };
  const db = await request(opening);

  function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      // A write is durable only once its transaction completes, not when the request succeeds.
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  return {
    all: () => run("readonly", (store) => store.getAll() as IDBRequest<OutboxEntry[]>),
    put: async (entry) => void (await run("readwrite", (store) => store.put(entry))),
    remove: async (id) => void (await run("readwrite", (store) => store.delete(id))),
  };
}

const LOCAL_KEY = "pocketclerk-outbox";

/** Fallback for a browser whose IndexedDB is missing or blocked: same data in localStorage. */
export function localStorageStore(storage: Storage = localStorage): OutboxStore {
  const read = (): OutboxEntry[] => {
    try {
      const parsed: unknown = JSON.parse(storage.getItem(LOCAL_KEY) ?? "[]");
      return Array.isArray(parsed) ? (parsed as OutboxEntry[]) : [];
    } catch {
      return [];
    }
  };
  const write = (entries: OutboxEntry[]) => storage.setItem(LOCAL_KEY, JSON.stringify(entries));
  return {
    all: async () => read(),
    put: async (entry) => write([...read().filter((row) => row.id !== entry.id), entry]),
    remove: async (id) => write(read().filter((row) => row.id !== id)),
  };
}

/**
 * The best durable store this browser offers, tried in order. Memory is the
 * last resort and only survives until reload, which the status bar says so.
 */
export async function openOutboxStore(): Promise<{ store: OutboxStore; durable: boolean }> {
  try {
    if (typeof indexedDB !== "undefined") return { store: await indexedDbStore(), durable: true };
  } catch {
    // fall through
  }
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("pocketclerk-probe", "1");
      localStorage.removeItem("pocketclerk-probe");
      return { store: localStorageStore(), durable: true };
    }
  } catch {
    // fall through
  }
  return { store: memoryStore(), durable: false };
}

/** Oldest sale first, so the till order is the order they happened. */
export function byCreatedAt(a: OutboxEntry, b: OutboxEntry): number {
  return a.createdAt - b.createdAt;
}
