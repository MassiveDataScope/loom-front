import { StateTimeline, type ChartState } from "@massivedatascope/loom-front/charts";
import { JsonTable } from "@massivedatascope/loom-front/data";

const jobs = new JsonTable({
  columns: [
    { name: "job", type: "utf8" },
    { name: "started_at", type: "timestamp" },
    { name: "ended_at", type: "timestamp" },
    { name: "status", type: "utf8" },
  ],
});
jobs.open();
jobs.append([
  { job: "extract", started_at: "2026-07-01T10:00:00Z", ended_at: "2026-07-01T10:20:00Z", status: "ok" },
  { job: "extract", started_at: "2026-07-01T10:30:00Z", ended_at: null, status: "running" },
]);
jobs.close("complete");

const STATES: readonly ChartState[] = [
  { value: "ok", label: "Succeeded", tone: "success", texture: "solid" },
  { value: "running", label: "Running", tone: "info", texture: "dots" },
];

export function Jobs({ now }: { readonly now: Date }) {
  return (
    <StateTimeline
      source={jobs}
      label="Jobs this morning"
      lane="job"
      start="started_at"
      end="ended_at"
      state="status"
      states={STATES}
      now={now}
    />
  );
}
