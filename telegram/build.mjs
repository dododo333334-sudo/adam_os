// Build one drop-in Apps Script file. Only pure rules and read-only helpers
// are allowlisted. No browser modules, web endpoints or financial writes.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
function pick(path, names) {
  const tree = ts.createSourceFile(
    path,
    read("../" + path),
    ts.ScriptTarget.Latest,
    true,
  );
  const todo = new Set(names.split(" "));
  const result = [];
  for (const s of tree.statements) {
    const key = ts.isFunctionDeclaration(s)
      ? s.name?.text
      : ts.isVariableStatement(s)
        ? s.declarationList.declarations[0].name.getText(tree)
        : "";
    if (todo.delete(key)) result.push(s.getText(tree).replace(/^export /, ""));
  }
  if (todo.size) throw Error("Missing " + [...todo]);
  return result.join("\n");
}
export function build() {
  const rules = [
    pick("src/Scooter.tsx", "day dashboard"),
    pick("src/household.ts", "later schedule"),
    pick(
      "finance-script/Code.gs",
      "zone require_ fields_ diff_ read_ valid_ parseRule_ calculate_ rules_ budgetColumns monthPattern recordColumns id_ text_ cash_ validateRecord_ records_ accounts_ noteImpact_ transactions_",
    ),
    pick(
      "finance-script/Portfolio.gs",
      "portfolioTables_ dateOnly_ validatePortfolio_",
    ),
    pick("finance-script/execution/Ledger.gs", "ledgerDay_ ledgerAttendance_"),
    pick(
      "src/finance/metrics.ts",
      "sum keyOf monthAt lengthOf group categoryKey budgetRows budget metrics",
    ),
    pick(
      "src/finance/portfolio.ts",
      "localDay inMonth closingDate dueDate dueInfo paymentLabel movement cardLedger cardReminders",
    ),
  ].join("\n");
  const js = ts.transpile(rules, {
    target: ts.ScriptTarget.ES2019,
    module: ts.ModuleKind.None,
    removeComments: true,
  });
  const code = read("runner.gs").replace("// GENERATED_RULES", () =>
    js.replaceAll(".at(-1)", ".slice(-1)[0]"),
  );
  if (
    /\b(?:doPost|doGet|setValues|appendRow|eval|exports|window|document)\b/.test(
      code,
    )
  )
    throw Error("Unexpected dependency");
  return code;
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  writeFileSync(new URL("AdamNotifications.gs", import.meta.url), build());
