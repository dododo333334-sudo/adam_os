// Bundle only the read dependencies. No SpreadsheetApp, admin or trigger functions
// in the API executable, even when called by its owner using scripts.run.
import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import ts from "typescript";
import { format } from "prettier";
import { fileURLToPath } from "node:url";

const here = (path) => new URL(path, import.meta.url);
export async function buildReader(live = false) {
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
    "validKey_",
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
  const template = readFileSync(here("Entry.gs"), "utf8");
  const result = await format(
    template
      .replace("/* LIVE */ false", String(live))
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
    tree.parseDiagnostics.length ||
    tree.statements.length !== 1 ||
    tree.statements[0].name?.text !== "financeRead" ||
    /SpreadsheetApp|ScriptApp|appendRow|insertSheet|setValues|doPost|Logger|console\./.test(
      result,
    )
  )
    throw Error("Unsafe execution bundle");
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const live = process.argv.includes("--live");
  const output = here(
    live ? "../../finance-executable/live/" : "../../finance-executable/",
  );
  const code = await buildReader(live);
  mkdirSync(output, { recursive: true });
  writeFileSync(new URL("Finance.gs", output), code);
  copyFileSync(here("appsscript.json"), new URL("appsscript.json", output));
  console.log("Read-only Apps Script files:", fileURLToPath(output));
}
