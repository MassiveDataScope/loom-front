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

export async function loadOrders(fetchRows: () => Promise<readonly JsonRow[]>) {
  orders.open();
  try {
    orders.append(await fetchRows());
    orders.close("complete");
  } catch (failure) {
    orders.fail(ApiError.from(failure, "request_failed"));
  }
}

export function Orders() {
  return <ResultsGrid buffer={orders} status={{ kind: "complete" }} />;
}
