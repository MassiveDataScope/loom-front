import { ApiError } from "@massivedatascope/loom-front/core";
import { JsonTable, type JsonRow } from "@massivedatascope/loom-front/data";
import { ResultsGrid } from "@massivedatascope/loom-front/grid";

export const orders = new JsonTable({
  columns: [
    { name: "order_id", type: "int64", isNullable: false },
    { name: "amount", type: "decimal" },
    { name: "created_at", type: "timestamp" },
  ],
});

let lastRequest = 0;

export async function loadOrders(fetchRows: () => Promise<readonly JsonRow[]>) {
  const request = ++lastRequest;
  orders.open();
  try {
    const rows = await fetchRows();
    if (request !== lastRequest) return; // A newer request owns the table now.
    orders.append(rows);
    orders.close("complete");
  } catch (failure) {
    if (request === lastRequest) orders.fail(ApiError.from(failure, "request_failed"));
  }
}

export function Orders() {
  return <ResultsGrid buffer={orders} status={{ kind: "complete" }} />;
}
