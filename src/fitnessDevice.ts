// Only a verified, opt-in credential belongs here. No fitness data or backups.
const endpoint = import.meta.env.VITE_FITNESS_ENDPOINT;
const store = "credentials";
const encode = (text: string) => new TextEncoder().encode(text);

type Saved = {
  wrappingKey: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  sealed: ArrayBuffer;
};

async function access<T>(
  mode: IDBTransactionMode,
  operation: (s: IDBObjectStore) => IDBRequest<T>,
  signal?: AbortSignal,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("adam-os.fitness", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error());
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () =>
      blocked ? request.result.close() : resolve(request.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      signal?.throwIfAborted();
      const tx = db.transaction(store, mode);
      const req = operation(tx.objectStore(store));
      const cancel = () => {
        if (req.readyState === "pending") tx.abort();
      };
      signal?.addEventListener("abort", cancel, { once: true });
      tx.oncomplete = () => {
        signal?.removeEventListener("abort", cancel);
        resolve(req.result);
      };
      tx.onabort = () => {
        signal?.removeEventListener("abort", cancel);
        reject(tx.error);
      };
    });
  } finally {
    db.close();
  }
}

export async function rememberKey(key: string, signal: AbortSignal) {
  const wrappingKey = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encode(endpoint) },
    wrappingKey,
    encode(key),
  );
  await access(
    "readwrite",
    (s) => s.put({ wrappingKey, iv, sealed }, endpoint),
    signal,
  );
}

export async function readKey(): Promise<string | undefined> {
  const saved = await access<Saved | undefined>("readonly", (s) =>
    s.get(endpoint),
  );
  if (!saved) return;
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: saved.iv, additionalData: encode(endpoint) },
    saved.wrappingKey,
    saved.sealed,
  );
  const key = new TextDecoder().decode(bytes);
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw new Error();
  return key;
}

export function forgetKey() {
  return access("readwrite", (s) => s.delete(endpoint));
}
