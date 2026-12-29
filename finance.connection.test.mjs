// Run the real client and browser CORS implementation on loopback only.
// Interpose a fixed local destination *after* verifying the Google request.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import {
  testClient,
  runURL,
  readId,
  token,
  scope,
  operation,
  command,
} from "./finance.fixture.mjs";

const servers = [];
async function serve(handler) {
  const s = createServer(handler);
  servers.push(s);
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  return "http://127.0.0.1:" + s.address().port;
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const caller = await serve((req, res) => {
    res.setHeader("Content-Type", "text/html");
    res.setHeader("Set-Cookie", "notForAPI=1; Path=/");
    res.end("<title>Local financial connection test</title>");
  });
  const key = randomBytes(32).toString("hex"),
    month = "2032-02";
  let scenario, trace;
  const output = await serve((_, res) => {
    trace.push("leaked redirect");
    res.end();
  });
  const api = await serve(async (req, res) => {
    const h = req.headers;
    trace.push(req.method);
    assert.equal(h.origin, caller);
    assert.equal(req.url, "/" + scenario);
    assert(!h.cookie && !h.referer);
    if (
      scenario !== "noCors" &&
      !(scenario === "blockedReply" && req.method === "POST")
    )
      res.setHeader("Access-Control-Allow-Origin", caller);
    if (req.method === "OPTIONS") {
      assert(!h.authorization);
      assert.equal(h["access-control-request-method"], "POST");
      assert.match(h["access-control-request-headers"], /authorization/);
      res.setHeader("Access-Control-Allow-Methods", "POST");
      res.setHeader(
        "Access-Control-Allow-Headers",
        scenario === "blockedHeader"
          ? "Content-Type"
          : "Content-Type,Authorization",
      );
      res.writeHead(204);
      res.end();
      return;
    }
    assert(h.authorization === "Bearer " + token);
    assert.equal(h["content-type"], "application/json");
    let body = "";
    for await (const part of req) body += part;
    const q = command(JSON.parse(body));
    assert(q.action === "month" && q.key === key && q.month === month);
    if (scenario === "redirect") {
      res.writeHead(307, { Location: output + "/result" });
      res.end();
      return;
    }
    if (scenario === "login") {
      res.end("<html>Sign in</html>");
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.statusCode =
      {
        expired: 401,
        denied: 403,
        missing: 404,
        limited: 429,
        outage: 503,
        bad: 400,
      }[scenario] || 200;
    const normal = operation({
      version: 1,
      timeZone: "Asia/Taipei",
      month,
      data: null,
    });
    res.end(
      JSON.stringify(
        {
          noEntry: {
            done: true,
            error: {
              code: 3,
              details: [
                { errorMessage: "Script function not found: financeRead" },
              ],
            },
          },
          noGrant: {
            done: true,
            error: {
              code: 7,
              details: [
                {
                  errorMessage:
                    "Authorization is required to perform that action.",
                },
              ],
            },
          },
          syntax: {
            done: true,
            error: {
              code: 3,
              details: [
                {
                  errorType: "SyntaxError",
                  errorMessage: "private error details",
                },
              ],
            },
          },
          backend: operation({ error: "unavailable" }),
          unknownError: operation({ error: "private error details" }),
          broken: { done: true, response: { result: "<html>private</html>" } },
          rpcDenied: { done: true, error: { code: 7 } },
          rpcExpired: { done: true, error: { code: 16 } },
          invalid: {
            done: true,
            error: { code: 3, message: "private error details" },
          },
          demo: {
            done: true,
            response: { result: JSON.stringify({ days: 1 }) },
          },
          incomplete: { ...normal, done: false },
          wrongKey: operation({ error: "unauthorized" }),
        }[scenario] || normal,
      ),
    );
  });
  const page = await browser.newPage();
  await page.goto(caller + "/adam_os/#/finance");
  await page.addScriptTag({ content: await testClient(true) });
  await page.evaluate(
    async ({ url, token, scope }) => {
      const native = window.fetch.bind(window);
      window.fetch = (dest, init) => {
        if (
          dest !== url ||
          init.credentials !== "omit" ||
          init.cache !== "no-store" ||
          init.referrerPolicy !== "no-referrer" ||
          init.redirect !== "error"
        )
          throw Error("transport");
        return native(window.destination, init);
      };
      window.google = {
        accounts: {
          oauth2: {
            initTokenClient: (options) => ({
              requestAccessToken: () =>
                options.callback({
                  scope,
                  access_token: token,
                  expires_in: 3600,
                }),
            }),
          },
        },
      };
      await window.FinanceTest.authorizeGoogle(
        new AbortController().signal,
        () => {},
      );
    },
    { url: runURL(readId), token, scope },
  );
  for (const [name, expected] of Object.entries({
    ok: "ok",
    noCors: "network",
    blockedHeader: "network",
    blockedReply: "network",
    redirect: "network",
    login: "response",
    expired: "expired",
    denied: "permission",
    missing: "deployment",
    rpcDenied: "permission",
    rpcExpired: "expired",
    invalid: "execution",
    noEntry: "entry",
    noGrant: "scriptAuth",
    syntax: "scriptSyntax",
    backend: "backend",
    unknownError: "backend",
    broken: "response",
    bad: "request",
    limited: "quota",
    outage: "service",
    demo: "deployment",
    incomplete: "deployment",
    wrongKey: "unauthorized",
    write: "permission",
  })) {
    scenario = name;
    trace = [];
    const status = await page.evaluate(
      async ({ key, month, address, write }) => {
        window.destination = address;
        try {
          const signal = new AbortController().signal;
          if (write)
            await window.FinanceTest.saveBudget(
              month,
              {
                id: "test123456789012345",
                scope: "總預算",
                category: "",
                base: 1,
                daily: 0,
                adjustment: 0,
                expected: 0,
              },
              key,
              signal,
            );
          else await window.FinanceTest.loadMonth(month, key, signal);
          return "ok";
        } catch (e) {
          return e.message;
        }
      },
      { key, month, address: api + "/" + name, write: name === "write" },
    );
    assert.equal(status, expected, name);
    assert.deepEqual(
      trace,
      name === "write"
        ? []
        : ["blockedHeader", "noCors"].includes(name)
          ? ["OPTIONS"]
          : ["OPTIONS", "POST"],
    );
    console.log(name, status, trace.join(" → "));
  }
} finally {
  await browser.close();
  for (const s of servers) {
    s.closeAllConnections();
    s.close();
  }
}
