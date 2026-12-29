// Build a single entry point. Read-only artifacts exclude all mutation handlers.
import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import ts from "typescript";
import { format } from "prettier";
import { fileURLToPath } from "node:url";

const here = (path) => new URL(path, import.meta.url);
export async function buildReader(
  live = false,
  settings = false,
  edit = false,
) {
  if (edit && !settings) throw Error("Editing needs settings");
  if (settings && !live) throw Error("Settings require a live ledger");
  const names = new Set([
    "zone",
    "budgetColumns",
    "monthPattern",
    "financeReads",
    "assetColumns",
    "recordColumns",
    "require_",
    "fields_",
    "ownerProperties_",
    "diff_",
    "read_",
    "valid_",
    "parseRule_",
    "calculate_",
    "rules_",
    "id_",
    "text_",
    "cash_",
    "validateRecord_",
    "records_",
    "accounts_",
    "noteImpact_",
    "transactions_",
    "assets_",
    "dashboard_",
    "portfolioTables_",
    "portfolio_",
    "dateOnly_",
    "validatePortfolio_",
  ]);
  if (settings)
    for (const name of [
      "financeWrites",
      "save_",
      "writeRecord_",
      "checkPortfolio_",
      "closingDate_",
      "loanBalance_",
    ])
      names.add(name);
  const declarations = [];
  for (const name of ["Code", "Portfolio"]) {
    const source = ts.createSourceFile(
      name + ".js",
      readFileSync(here("../" + name + ".gs"), "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    for (const statement of source.statements) {
      const id = ts.isFunctionDeclaration(statement)
        ? statement.name.text
        : ts.isVariableStatement(statement) &&
            statement.declarationList.declarations.length === 1
          ? statement.declarationList.declarations[0].name.text
          : null;
      if (names.delete(id)) declarations.push(statement.getText(source));
    }
  }
  if (names.size) throw Error("Missing read dependencies: " + [...names]);
  if (live) declarations.push(readFileSync(here("Ledger.gs"), "utf8"));
  if (settings) declarations.push(readFileSync(here("Settings.gs"), "utf8"));
  if (edit) declarations.push(readFileSync(here("Journal.gs"), "utf8"));
  const template = readFileSync(here("Entry.gs"), "utf8");
  const result = await format(
    template
      .replace("/* LIVE */ false", String(live))
      .replace("/* SETTINGS */ false", String(settings))
      .replace("/* EDIT */ false", String(edit))
      .replace("// SHARED_READERS", () => declarations.join("\n")),
    { parser: "babel" },
  );
  const tree = ts.createSourceFile(
    "Finance.js",
    result,
    ts.ScriptTarget.Latest,
    true,
  );
  if (
    /FINANCE_KEY_SHA256|validKey_|q\.key\b/.test(result) ||
    tree.parseDiagnostics.length ||
    tree.statements.length !== 1 ||
    tree.statements[0].name?.text !== "financeRead" ||
    (!settings &&
      /appendRow|Values.append|Spreadsheets.create|setProperty/.test(result)) ||
    /SpreadsheetApp|ScriptApp|insertSheet|setValues|doPost|Logger|console\./.test(
      result,
    )
  )
    throw Error("Unsafe execution bundle");
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const edit = process.argv.includes("--edit");
  const settings = edit || process.argv.includes("--settings");
  const live = settings || process.argv.includes("--live");
  const output = here(
    edit
      ? "../../finance-executable/edit/"
      : settings
        ? "../../finance-executable/settings/"
        : live
          ? "../../finance-executable/live/"
          : "../../finance-executable/",
  );
  const code = await buildReader(live, settings, edit);
  mkdirSync(output, { recursive: true });
  writeFileSync(new URL("Finance.gs", output), code);
  if (settings) {
    const manifest = JSON.parse(readFileSync(here("appsscript.json"), "utf8"));
    if (edit)
      manifest.oauthScopes[0] = "https://www.googleapis.com/auth/spreadsheets";
    else
      manifest.oauthScopes.push("https://www.googleapis.com/auth/drive.file");
    writeFileSync(
      new URL("appsscript.json", output),
      JSON.stringify(manifest, null, 2),
    );
  } else
    copyFileSync(here("appsscript.json"), new URL("appsscript.json", output));
  console.log("Apps Script files:", fileURLToPath(output));
}
