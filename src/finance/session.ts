import { clearMonths } from "./months";
import { clearGoogle, checkGoogle } from "./oauth";
let unlocked = false;
// Only a preference. Every restore still needs a fresh Google grant and server check.
const preference = "adam-os.finance.resume.v1";
export function resumeEnabled() {
  try {
    return localStorage.getItem(preference) === "yes";
  } catch {
    return false;
  }
}
export function rememberResume(enabled: boolean) {
  try {
    if (enabled) localStorage.setItem(preference, "yes");
    else localStorage.removeItem(preference);
  } catch {
    /* Storage may be disabled. */
  }
}
const events = new EventTarget();
const channel =
  typeof BroadcastChannel === "function"
    ? new BroadcastChannel("adam-os.finance.lock")
    : null;
export function lock(reason = "已鎖定", notify = false) {
  clearGoogle();
  unlocked = false;
  clearMonths();
  if (notify) rememberResume(false);
  events.dispatchEvent(new CustomEvent("lock", { detail: reason }));
  if (notify) channel?.postMessage("lock");
}
export function onLock(fn: (reason: string) => void) {
  const listener = (event: Event) => fn((event as CustomEvent<string>).detail);
  events.addEventListener("lock", listener);
  return () => events.removeEventListener("lock", listener);
}
export function isUnlocked() {
  checkGoogle();
  return unlocked;
}
export function startSession() {
  clearMonths();
  unlocked = true;
}
channel?.addEventListener("message", () => lock());
window.addEventListener("pagehide", () => lock());
for (const event of ["pageshow", "focus", "pointerdown", "keydown"])
  window.addEventListener(event, isUnlocked, true);
document.addEventListener("visibilitychange", isUnlocked, true);
