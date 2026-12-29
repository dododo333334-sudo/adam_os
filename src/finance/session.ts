import { clearMonths } from "./months";
import { clearGoogle, checkGoogle } from "./oauth";
// The deadline is fixed when Google authorization succeeds, not on each read.
const lifetime = 30 * 60 * 1000;
let unlocked = false,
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
  unlocked = false;
  clearMonths();
  window.clearTimeout(timer);
  events.dispatchEvent(new CustomEvent("lock", { detail: reason }));
  if (notify) channel?.postMessage("lock");
}
export function onLock(fn: (reason: string) => void) {
  const listener = (event: Event) => fn((event as CustomEvent<string>).detail);
  events.addEventListener("lock", listener);
  return () => events.removeEventListener("lock", listener);
}
export function isUnlocked() {
  if (unlocked) {
    const elapsed = Date.now() - wall;
    if (
      elapsed < 0 ||
      elapsed >= lifetime ||
      performance.now() - monotonic >= lifetime
    )
      lock("已逾 30 分鐘，請重新解鎖");
  }
  checkGoogle();
  return unlocked;
}
export function startSession() {
  window.clearTimeout(timer);
  clearMonths();
  unlocked = true;
  wall = Date.now();
  monotonic = performance.now();
  timer = window.setTimeout(() => lock("已逾 30 分鐘，請重新解鎖"), lifetime);
}
channel?.addEventListener("message", () => lock());
window.addEventListener("pagehide", () => lock());
for (const event of ["pageshow", "focus", "pointerdown", "keydown"])
  window.addEventListener(event, isUnlocked, true);
document.addEventListener("visibilitychange", isUnlocked, true);
