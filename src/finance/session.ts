import { clearGoogle, checkGoogle } from "./oauth";
// A single unlocked window per document. Never serialize or broadcast the key.
const lifetime = 30 * 60 * 1000;
let key = "",
  wall = 0,
  monotonic = 0,
  timer: number | undefined;
const events = new EventTarget();
const channel =
  typeof BroadcastChannel === "function"
    ? new BroadcastChannel("adam-os.finance.lock")
    : null;
export function lock(reason = "已鎖定", notify = false) {
  clearGoogle();
  key = "";
  window.clearTimeout(timer);
  events.dispatchEvent(new CustomEvent("lock", { detail: reason }));
  if (notify) channel?.postMessage("lock");
}
export function onLock(fn: (reason: string) => void) {
  const listener = (event: Event) => fn((event as CustomEvent<string>).detail);
  events.addEventListener("lock", listener);
  return () => events.removeEventListener("lock", listener);
}
export function sessionKey() {
  if (key) {
    const elapsed = Date.now() - wall;
    if (
      elapsed < 0 ||
      elapsed >= lifetime ||
      performance.now() - monotonic >= lifetime
    )
      lock("已逾 30 分鐘，請重新解鎖");
  }
  checkGoogle();
  return key;
}
export function startSession(value: string) {
  window.clearTimeout(timer);
  key = value;
  wall = Date.now();
  monotonic = performance.now();
  timer = window.setTimeout(() => lock("已逾 30 分鐘，請重新解鎖"), lifetime);
}
channel?.addEventListener("message", () => lock());
window.addEventListener("pagehide", () => lock());
for (const event of ["pageshow", "focus", "pointerdown", "keydown"])
  window.addEventListener(event, sessionKey, true);
document.addEventListener("visibilitychange", sessionKey, true);
