// Run after the Pages build, before uploading the artifact. Never print IDs.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const env = process.env;
if (
  env.GITHUB_REPOSITORY === "dododo333334-sudo/adam_os" &&
  env.GITHUB_REF === "refs/heads/main"
) {
  const read = env.VITE_FINANCE_LIVE_DEPLOYMENT_ID;
  const edit = env.VITE_FINANCE_EDIT_DEPLOYMENT_ID;
  const id = edit || read;
  assert(/^AKfy[\w-]{30,240}$/.test(id), "Invalid Pages API executable ID");
  assert(!edit || edit !== read, "Read-only ID cannot enable editing");
  const assets = join(process.argv[2] || "dist", "assets");
  const js = readdirSync(assets)
    .filter((name) => name.endsWith(".js"))
    .map((name) => readFileSync(join(assets, name), "utf8"))
    .join("\n");
  assert(js.includes(id), "Unexpected finance endpoint");
  assert(
    js.includes(edit ? "adam-journal-v1" : "adam-ledger-readonly-v1"),
    "Wrong finance mode",
  );
  assert(
    !/isolatedReadOnlyFixture|LOCAL_EDIT_DEPLOYMENT_PLACEHOLDER|FINANCE_SHEET_ID|FINANCE_KEY_SHA256/.test(
      js,
    ),
    "Unexpected test or server configuration",
  );
  console.log(
    edit
      ? "Finance Pages: journal verified"
      : "Finance Pages: read-only verified",
  );
}
