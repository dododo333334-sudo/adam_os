// Chromium enforces CORS between three real loopback origins. No Google calls.
// The only test substitution is the destination of the browser's fetch().
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { build } from "vite";

const [bundle] = await build({
  configFile: false,
  logLevel: "silent",
  define: {
    "import.meta.env.VITE_FINANCE_ENDPOINT": JSON.stringify(
      "https://script.google.com/macros/s/financeMock/exec",
    ),
  },
  build: {
    write: false,
    lib: {
      entry: "src/finance/client.ts",
      name: "FinanceTest",
      formats: ["iife"],
    },
  },
});
const servers = [];
async function listen(handler) {
  const server = createServer(handler);
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const caller = await listen((req, res) => {
    res.setHeader("Content-Type", "text/html");
    res.end("<!doctype html><title>Local test</title>");
  });
  let scenario, requests;
  const credential = randomBytes(32).toString("hex");
  const json = JSON.stringify({
    version: 1,
    timeZone: "Asia/Taipei",
    month: "2032-02",
    data: null,
  });
  function cors(req, res, mode) {
    // Echo only in this local fixture to model a permissive response.
    if (mode !== "absent")
      res.setHeader(
        "Access-Control-Allow-Origin",
        mode === "wildcard" ? "*" : req.headers.origin,
      );
    if (mode !== "withoutCredentials")
      res.setHeader("Access-Control-Allow-Credentials", "true");
  }
  const output = await listen((req, res) => {
    requests.push({ method: req.method, origin: req.headers.origin });
    cors(req, res, scenario === "finalBlocked" ? "absent" : "ok");
    res.setHeader("Content-Type", "application/json");
    res.end(json);
  });
  const entry = await listen(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    requests.push({
      method: req.method,
      origin: req.headers.origin,
      match:
        raw ===
        JSON.stringify({ action: "month", month: "2032-02", key: credential }),
      type: req.headers["content-type"],
      path: req.url,
    });
    cors(req, res, scenario === "firstBlocked" ? "absent" : scenario);
    if (["redirect", "firstBlocked", "finalBlocked"].includes(scenario)) {
      res.writeHead(302, { Location: output + "/result" });
      res.end();
      return;
    }
    if (scenario === "login") {
      res.setHeader("Content-Type", "text/html");
      res.end("<!doctype html><title>Login</title>");
      return;
    }
    if (scenario === "denied") res.statusCode = 403;
    res.setHeader("Content-Type", "application/json");
    res.end(
      scenario === "unauthorized"
        ? JSON.stringify({ error: "unauthorized" })
        : json,
    );
  });
  const page = await browser.newPage();
  await page.goto(caller + "/adam_os/#/finance");
  await page.addScriptTag({ content: bundle.output[0].code });
  await page.evaluate((dest) => {
    const native = window.fetch.bind(window);
    window.fetch = (url, init) => {
      if (
        url !== "https://script.google.com/macros/s/financeMock/exec" ||
        init.credentials !== "include" ||
        init.cache !== "no-store" ||
        init.referrerPolicy !== "no-referrer"
      )
        throw Error("transport");
      return native(dest + "/exec", init);
    };
  }, entry);
  for (const [name, expected] of Object.entries({
    ok: "ok",
    redirect: "ok",
    wildcard: "unavailable",
    absent: "unavailable",
    withoutCredentials: "unavailable",
    firstBlocked: "unavailable",
    finalBlocked: "unavailable",
    login: "unavailable",
    denied: "unauthorized",
    unauthorized: "unauthorized",
  })) {
    scenario = name;
    requests = [];
    const value = await page.evaluate(async (key) => {
      try {
        await window.FinanceTest.loadMonth(
          "2032-02",
          key,
          new AbortController().signal,
        );
        return "ok";
      } catch (e) {
        return e.message;
      }
    }, credential);
    assert.equal(value, expected, name);
    assert.deepEqual(requests[0], {
      method: "POST",
      origin: caller,
      match: true,
      type: "text/plain;charset=UTF-8",
      path: "/exec",
    });
    assert.equal(
      requests.length,
      ["redirect", "finalBlocked"].includes(name) ? 2 : 1,
    );
    if (requests.length === 2)
      assert.deepEqual(requests[1], { method: "GET", origin: "null" });
    console.log(name, value, requests.map((r) => r.method).join(" → "));
  }
} finally {
  await browser.close();
  for (const s of servers) {
    s.closeAllConnections();
    s.close();
  }
}
