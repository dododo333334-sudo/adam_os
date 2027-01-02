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
let renewAt = Infinity;
export function renewalDelay() {
  if (!Number.isFinite(renewAt)) return Infinity;
  return Math.min(renewAt - Date.now(), tick - performance.now() - 300000);
}
export function consumeRenewal() {
  renewAt = Infinity;
}
let expire: (() => void) | undefined;
export function clearGoogle() {
  clearTimeout(timeout);
  access = "";
  renewAt = Infinity;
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
// Interactive requests start on a user click. A late popup result cannot
// restore a cancelled session, even when the user has since reconnected.
export function authorizeGoogle(
  signal: AbortSignal,
  onExpiry: () => void,
  automatic = false,
  verify?: (candidate: string) => Promise<void>,
) {
  if (!automatic) clearGoogle();
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(Error("cancelled"));
    let done = false;
    let timer = setTimeout(
      () => finish("cancelled"),
      automatic ? 12000 : 120000,
    );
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
          prompt: automatic ? "none" : "select_account",
          error_callback: (e) =>
            finish(e.type === "popup_closed" ? "cancelled" : "google"),
          callback: async (r) => {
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
            const deadline = Date.now() + duration;
            const until = performance.now() + duration;
            if (verify) {
              clearTimeout(timer);
              timer = setTimeout(() => finish("timeout"), 35000);
              try {
                await verify("Bearer " + r.access_token);
              } catch (error) {
                return finish(
                  error instanceof Error ? error.message : "google",
                );
              }
              if (done || signal.aborted) return;
              checkGoogle();
              if (!access || done || signal.aborted) return finish("expired");
            }
            const remaining = Math.min(
              deadline - Date.now(),
              until - performance.now(),
            );
            if (remaining <= 0) return finish("expired");
            clearGoogle();
            access = r.access_token;
            wall = deadline;
            tick = until;
            // Do not loop on unusually short grants.
            renewAt = remaining > 360000 ? wall - 300000 : Infinity;
            expire = onExpiry;
            timeout = setTimeout(() => {
              clearGoogle();
              onExpiry();
            }, remaining);
            finish();
          },
        })
        .requestAccessToken();
    } catch {
      finish("google");
    }
  });
}

// Keep vehicle access separate from finance sessions and request read-only access.
export function requestSheetReader(automatic: boolean) {
  return requestSheetGrant(
    automatic,
    "https://www.googleapis.com/auth/spreadsheets.readonly",
  );
}
export function requestMealEditor(automatic = false) {
  return requestSheetGrant(
    automatic,
    "https://www.googleapis.com/auth/spreadsheets",
  );
}
function requestSheetGrant(automatic: boolean, scope: string) {
  return new Promise<Grant>((resolve, reject) => {
    const oauth = gis();
    if (!oauth) return reject(Error("google"));
    oauth
      .initTokenClient({
        client_id: clientId,
        scope,
        include_granted_scopes: false,
        prompt: automatic ? "none" : "select_account",
        callback: (r) =>
          !r.error && r.access_token && r.scope?.trim() === scope
            ? resolve(r)
            : reject(Error("scope")),
        error_callback: () => reject(Error("popup")),
      })
      .requestAccessToken();
  });
}
