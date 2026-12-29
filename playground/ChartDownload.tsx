import { useState, type RefObject } from "react";
import type { ChartHandle } from "../src/charts";
import { Button } from "../src/ui";

/** Time the browser has to pick the file up: Safari does so after the click has returned. */
const KEPT_FOR_MS = 60_000;

/** Saves what a chart shows as a PNG; where the button goes is the host's choice. */
export function ChartDownload({ chart }: Readonly<{ chart: RefObject<ChartHandle | null> }>) {
  const [failure, setFailure] = useState<string>();
  const download = async () => {
    setFailure(undefined);
    const picture = await chart.current?.toImage();
    if (!picture) return;
    const link = document.createElement("a");
    const url = URL.createObjectURL(picture);
    link.href = url;
    link.download = "chart.png";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), KEPT_FOR_MS);
  };
  return (
    <>
      <Button onClick={() => void download().catch((error: Error) => setFailure(error.message))}>Download image</Button>
      {failure === undefined ? null : <p role="alert">The image could not be saved: {failure}</p>}
    </>
  );
}
