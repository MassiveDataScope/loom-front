import { useRef } from "react";
import { BarChart, type ChartHandle } from "@massivedatascope/loom-front/charts";
import { JsonTable } from "@massivedatascope/loom-front/data";

const orders = new JsonTable({
  columns: [
    { name: "region", type: "utf8" },
    { name: "orders", type: "int64" },
  ],
});
orders.open();
orders.append([
  { region: "North", orders: 120 },
  { region: "South", orders: 87 },
]);
orders.close("complete");

export function Orders({ onImage }: { readonly onImage: (png: Blob) => void }) {
  const chart = useRef<ChartHandle>(null);
  const takeImage = async () => {
    const png = await chart.current?.toImage();
    if (png) onImage(png);
  };
  return (
    <>
      <BarChart
        ref={chart}
        source={orders}
        label="Orders by region"
        category="region"
        series={[{ column: "orders", label: "Orders" }]}
      />
      <button type="button" onClick={() => void takeImage()}>
        Save image
      </button>
    </>
  );
}
