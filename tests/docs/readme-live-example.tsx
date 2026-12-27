import { useEffect, useSyncExternalStore } from "react";
import { LiveTable, type JsonRow } from "@massivedatascope/loom-front/data";
import { ResultsGrid } from "@massivedatascope/loom-front/grid";
import { LoomClient } from "@massivedatascope/loom-front/http";
import { EventChannel } from "@massivedatascope/loom-front/live";
import type { paths } from "./schema";

const client = new LoomClient<paths>({ baseUrl: "/api/v1" });

export const readings = new LiveTable({
  columns: [
    { name: "sensor", type: "utf8", isNullable: false },
    { name: "value", type: "float64" },
    { name: "read_at", type: "timestamp" },
  ],
  maxRows: 5_000,
});
readings.open();

export const channel = new EventChannel({
  open: async (init) => (await client.api.GET("/readings/events", { ...init, parseAs: "stream" })).response,
  onProblem: (problem) => console.error(problem.code),
});

channel.onEvent((event) => {
  if (event.type === "readings") readings.append(JSON.parse(event.data) as JsonRow[]);
});

export function Readings() {
  const { state, mayHaveGap } = useSyncExternalStore(channel.subscribe, channel.getSnapshot);

  useEffect(() => {
    channel.connect();
    return () => channel.close();
  }, []);

  return (
    <>
      <p>
        Connection: {state}
        {mayHaveGap ? " (some readings may be missing)" : null}
      </p>
      <ResultsGrid buffer={readings} status={{ kind: "complete" }} isFollowing />
    </>
  );
}
