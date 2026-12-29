// Public GIS browser identifier, never a client secret.
export const clientId =
  "131502864873-vmdbssq3sp0sap0j5b31boj7092q4uik.apps.googleusercontent.com";
export const editorDeployment = import.meta.env.VITE_FINANCE_EDIT_DEPLOYMENT_ID;
export const journalMode = !!editorDeployment;
const sheets =
  "https://www.googleapis.com/auth/spreadsheets" +
  (journalMode ? "" : ".readonly");
const email = "https://www.googleapis.com/auth/userinfo.email";
export const expiredMessage = "Google 授權已過期，請重新授權。";
type Grant = {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
};
type Identity = {
  accounts: {
    oauth2: {
      initTokenClient(options: {
        client_id: string;
        scope: string;
        include_granted_scopes: false;
        prompt: string;
        callback: (r: Grant) => void;
        error_callback: (e: { type: string }) => void;
      }): { requestAccessToken: () => void };
    };
  };
};
function gis() {
  return (globalThis as typeof globalThis & { google?: Identity }).google
    ?.accounts?.oauth2;
}
let loading: Promise<void> | undefined;
export function prepareGoogle() {
  if (gis()) return Promise.resolve();
  if (!loading)
    loading = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      const fail = () => {
        clearTimeout(timer);
        script.remove();
        loading = undefined;
        reject(Error("google"));
      };
      const timer = setTimeout(fail, 12000);
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => {
        if (!gis()) return fail();
        clearTimeout(timer);
        resolve();
      };
      script.onerror = fail;
      document.head.appendChild(script);
    });
  return loading;
}
let access = "",
  wall = 0,
  tick = 0,
  timeout: ReturnType<typeof setTimeout> | undefined;
let expire: (() => void) | undefined;
export function clearGoogle() {
  clearTimeout(timeout);
  access = "";
  expire = undefined;
}
export function checkGoogle() {
  if (access && (Date.now() >= wall || performance.now() >= tick)) {
    const fn = expire;
    clearGoogle();
    fn?.();
  }
}
export function authorization() {
  checkGoogle();
  if (!access) throw Error("expired");
  return "Bearer " + access;
}
// Called synchronously in the user click handler. A late popup result cannot
// restore a cancelled session, even when the user has since reconnected.
export function authorizeGoogle(signal: AbortSignal, onExpiry: () => void) {
  clearGoogle();
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(Error("cancelled"));
    let done = false;
    const timer = setTimeout(() => finish("cancelled"), 120000);
    const cancel = () => finish("cancelled");
    function finish(error?: string) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      if (error) reject(Error(error));
      else resolve();
    }
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const sdk = gis();
      if (!sdk) return finish("google");
      sdk
        .initTokenClient({
          client_id: clientId,
          scope: sheets + " " + email,
          include_granted_scopes: false,
          prompt: "select_account",
          error_callback: (e) =>
            finish(e.type === "popup_closed" ? "cancelled" : "google"),
          callback: (r) => {
            if (done || signal.aborted) return;
            if (r.error)
              return finish(
                r.error === "access_denied" ? "cancelled" : "google",
              );
            const scopes = (r.scope || "").split(/\s+/).filter(Boolean);
            if (
              !scopes.includes(sheets) ||
              !(scopes.includes(email) || scopes.includes("email")) ||
              scopes.some(
                (s) => ![sheets, email, "email", "openid"].includes(s),
              )
            )
              return finish("scope");
            const lifetime = Number(r.expires_in) * 1000;
            if (!r.access_token || !Number.isFinite(lifetime) || lifetime <= 0)
              return finish("expired");
            const duration = Math.min(lifetime, 86400000);
            access = r.access_token;
            wall = Date.now() + duration;
            tick = performance.now() + duration;
            expire = onExpiry;
            timeout = setTimeout(() => {
              clearGoogle();
              onExpiry();
            }, duration);
            finish();
          },
        })
        .requestAccessToken();
    } catch {
      finish("google");
    }
  });
}
