import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { build } from "vite";

export const token = randomBytes(32).toString("hex");
export const mockId = "financeMock";
export const readId = "isolatedReadOnlyFixture";
export const runURL = (id) =>
  "https://script.googleapis.com/v1/scripts/" + id + ":run";
export const scope =
  "https://www.googleapis.com/auth/spreadsheets.readonly https://www.googleapis.com/auth/userinfo.email";
export const operation = (data) => ({
  done: true,
  response: {
    result: JSON.stringify({
      source: "adam-sheets-v2",
      ...(data.error ? { error: data.error } : { data }),
    }),
  },
});
export function command(body) {
  assert.equal(body.function, "financeRead");
  assert.equal(body.devMode, false);
  assert.equal(body.parameters.length, 1);
  const payload = JSON.parse(body.parameters[0]);
  assert(!Object.hasOwn(payload, "key"));
  return payload;
}
export async function testClient(browser = false) {
  const [result] = await build({
    mode: browser ? "production" : "finance-mock",
    configFile: false,
    logLevel: "silent",
    define: {
      "import.meta.env.VITE_FINANCE_DEPLOYMENT_ID": JSON.stringify(
        browser ? readId : mockId,
      ),
    },
    plugins: [
      {
        name: "fixture",
        transform(source, id) {
          if (id.endsWith("/src/finance/client.ts"))
            return (
              source + '\nexport {authorizeGoogle,clearGoogle} from "./oauth";'
            );
        },
      },
    ],
    build: {
      lib: {
        entry: "src/finance/client.ts",
        name: "FinanceTest",
        formats: [browser ? "iife" : "es"],
      },
      write: false,
    },
  });
  return result.output[0].code;
}
export async function mockGoogle(p) {
  await p.route("https://accounts.google.com/gsi/client", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      headers: { "Cache-Control": "no-store" },
      body: `window.google={accounts:{oauth2:{initTokenClient(config){
     (window.prompts??=[]).push(config.prompt);
     window.grantOptions={id:config.client_id,scopes:config.scope,include:config.include_granted_scopes};
     return {requestAccessToken(){
       const result=window.grantMode;
       if(result==="closed")return config.error_callback({type:"popup_closed"});
       if(result==="blocked")return config.error_callback({type:"popup_failed_to_open"});
       if(result==="denied")return config.callback({error:"access_denied"});
       const grant=()=>config.callback({access_token:${JSON.stringify(token)},scope:result==="partial"?"email":result==="broad"?config.scope+" https://www.googleapis.com/auth/spreadsheets":config.scope,expires_in:result==="short"?5:3600});
       if(result==="pending")window.completeGrant=grant;else grant();
     }};
   }}}};`,
    }),
  );
}
