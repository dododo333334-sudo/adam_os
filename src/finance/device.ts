import { endpoint, configured } from "./client";
// Only enable credential enrollment on an explicitly reviewed, isolated origin.
// The public origin pin is not a secret. Never derive it from the current URL.
const trustedOrigin =
  (location.protocol === "https:" || location.hostname === "localhost") &&
  import.meta.env.VITE_FINANCE_DEVICE_ORIGIN === location.origin;
export const deviceStorage = (() => {
  try {
    return (
      window.isSecureContext && window.top === window && !!window.indexedDB
    );
  } catch {
    return false;
  }
})();
export const canEnroll =
  configured &&
  trustedOrigin &&
  deviceStorage &&
  !!window.PublicKeyCredential &&
  !!navigator.credentials &&
  !!crypto.subtle;
const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));
type DeviceRecord = {
  id: ArrayBuffer;
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  localIV: Uint8Array<ArrayBuffer>;
  local: CryptoKey;
  box: ArrayBuffer;
};
async function storage(signal: AbortSignal, value?: DeviceRecord | null) {
  if (!deviceStorage) throw Error();
  signal.throwIfAborted();
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("adam-os.finance.v2", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("vault");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(Error());
  });
  try {
    signal.throwIfAborted();
    return await new Promise<DeviceRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(
        "vault",
        value === undefined ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("vault");
      const read = value === undefined ? store.get(endpoint) : null;
      if (value === null) store.clear();
      else if (value) store.add(value, endpoint);
      const abort = () => {
        try {
          tx.abort();
        } catch {
          /* Already completed. */
        }
      };
      signal.addEventListener("abort", abort, { once: true });
      tx.onabort = () => {
        signal.removeEventListener("abort", abort);
        reject(Error());
      };
      tx.oncomplete = () => {
        signal.removeEventListener("abort", abort);
        resolve(read?.result);
      };
    });
  } finally {
    db.close();
  }
}
export async function remembered(signal: AbortSignal) {
  return !!(await storage(signal));
}
export async function forget() {
  await storage(new AbortController().signal, null);
}

async function verifiedKey(
  id: ArrayBuffer,
  salt: Uint8Array<ArrayBuffer>,
  signal: AbortSignal,
) {
  const result = await navigator.credentials.get({
    signal,
    publicKey: {
      challenge: random(32),
      rpId: location.hostname,
      userVerification: "required",
      allowCredentials: [{ id, type: "public-key", transports: ["internal"] }],
      timeout: 60000,
      extensions: { prf: { eval: { first: salt } } },
    },
  });
  if (
    !(result instanceof PublicKeyCredential) ||
    !(result.response instanceof AuthenticatorAssertionResponse)
  )
    throw Error();
  const auth = new Uint8Array(result.response.authenticatorData);
  const expected = new Uint8Array(id);
  if (
    auth.length < 37 ||
    (auth[32] & 5) !== 5 ||
    result.rawId.byteLength !== id.byteLength ||
    new Uint8Array(result.rawId).some((b, i) => expected[i] !== b)
  )
    throw Error();
  const output = result.getClientExtensionResults().prf?.results?.first;
  if (!output || output.byteLength !== 32) throw Error();
  const bytes = ArrayBuffer.isView(output)
    ? new Uint8Array(output.buffer, output.byteOffset, output.byteLength)
    : new Uint8Array(output);
  try {
    return await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
  } finally {
    bytes.fill(0);
  }
}
function cipher(iv: Uint8Array<ArrayBuffer>) {
  return {
    name: "AES-GCM",
    iv,
    additionalData: new TextEncoder().encode(
      JSON.stringify(["finance-account-v2", location.origin, endpoint]),
    ),
  };
}
export async function enroll(key: string, signal: AbortSignal) {
  if (!canEnroll) throw Error();
  const created = await navigator.credentials.create({
    signal,
    publicKey: {
      rp: { id: location.hostname, name: "Adam OS 財務中心" },
      user: { id: random(32), name: "adam-finance", displayName: "財務中心" },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },
        { type: "public-key", alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "preferred",
      },
      challenge: random(32),
      timeout: 60000,
      extensions: { prf: {} },
    },
  });
  if (
    !(created instanceof PublicKeyCredential) ||
    !created.getClientExtensionResults().prf?.enabled
  )
    throw Error();
  const id = created.rawId,
    salt = random(32),
    iv = random(12),
    localIV = random(12);
  const prf = await verifiedKey(id, salt, signal);
  const local = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const bytes = new TextEncoder().encode(key);
  try {
    const inner = await crypto.subtle.encrypt(cipher(iv), prf, bytes);
    const box = await crypto.subtle.encrypt(cipher(localIV), local, inner);
    await storage(signal, { id, salt, iv, localIV, local, box });
  } finally {
    bytes.fill(0);
  }
}
export async function unlock(signal: AbortSignal) {
  if (!canEnroll) throw Error();
  const entry = await storage(signal);
  if (!entry) throw Error();
  const { id, salt, iv, localIV, local, box } = entry;
  const prf = await verifiedKey(id, salt, signal);
  const inner = await crypto.subtle.decrypt(cipher(localIV), local, box);
  const bytes = new Uint8Array(
    await crypto.subtle.decrypt(cipher(iv), prf, inner),
  );
  try {
    signal.throwIfAborted();
    const key = new TextDecoder().decode(bytes);
    if (!/^[a-f0-9]{64}$/.test(key)) throw Error();
    return key;
  } finally {
    bytes.fill(0);
  }
}
