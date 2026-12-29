import type { SessionAccount } from "@massivedatascope/loom-front/core";
import { JsonTable } from "@massivedatascope/loom-front/data";
import { CsvButton } from "@massivedatascope/loom-front/grid";
import { Can } from "@massivedatascope/loom-front/react";

const parts = new JsonTable({
  columns: [
    { name: "part", type: "utf8" },
    { name: "stock", type: "int64" },
  ],
});
parts.open();
parts.append([
  { part: "Axle", stock: 4 },
  { part: "=Bolt", stock: -5 },
]);
parts.close("complete");

export function Export({ account }: { readonly account: SessionAccount | undefined }) {
  return (
    <Can account={account} role={["editor", "auditor"]} fallback={<p>Ask for access to download.</p>}>
      <CsvButton source={parts} fileName="parts" />
    </Can>
  );
}
