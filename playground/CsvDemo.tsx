import { useState } from "react";
import { JsonTable } from "../src/data";
import { CsvButton } from "../src/grid";
import { Can } from "../src/react";
import { Button, Panel } from "../src/ui";
import { ChoiceGroup } from "./ChoiceGroup";
import styles from "./playground.module.css";

const ANSWERS = ["Whole answer", "Cut short"] as const;
const ROLES = ["As viewer", "As editor"] as const;

/** Rows that would trouble a spreadsheet: formulas, a null beside an empty text, and numbers past 2^53. */
class Export {
  static readonly rows = Export.load();

  private static load(): JsonTable {
    const table = new JsonTable({
      columns: [
        { name: "part", type: "utf8" },
        { name: "=note", type: "utf8" },
        { name: "stock", type: "int64" },
        { name: "price", type: "decimal" },
      ],
    });
    table.open();
    table.append([
      { part: "Axle, long", "=note": "=SUM(A1:A9)", stock: "-5", price: "1234.50" },
      { part: 'Bolt "M8"', "=note": "", stock: "9223372036854775807", price: "-0.10" },
      { part: "Cam", "=note": null, stock: null, price: null },
    ]);
    table.close("complete");
    return table;
  }
}

export function CsvDemo() {
  const [answer, setAnswer] = useState<(typeof ANSWERS)[number]>("Whole answer");
  const [role, setRole] = useState<(typeof ROLES)[number]>("As editor");
  const account = { id: "1", name: "Ana", roles: [role === "As editor" ? "editor" : "viewer"] };

  return (
    <Panel title="CSV download and roles">
      <div className={styles.stack}>
        <ChoiceGroup label="Answer" choices={ANSWERS} chosen={answer} onChoose={(choice) => setAnswer(choice)} />
        <CsvButton
          source={Export.rows}
          status={{ kind: answer === "Cut short" ? "truncated" : "complete" }}
          fileName="parts"
        />
        <ChoiceGroup label="Role" choices={ROLES} chosen={role} onChoose={(choice) => setRole(choice)} />
        <Can account={account} role="editor" fallback={<p>Only an editor is shown the delete button.</p>}>
          <div className={styles.row}>
            <Button variant="danger">Delete parts</Button>
          </div>
        </Can>
      </div>
    </Panel>
  );
}
