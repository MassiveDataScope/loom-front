import { useEffect, useState, useSyncExternalStore } from "react";
import { LiveTable, type JsonRow } from "../src/data";
import { ResultsGrid } from "../src/grid";
import { EventChannel, type ChannelState } from "../src/live";
import { MemoryEventStream } from "../src/testing";
import { Button, EmptyState, Panel, StatusBar, type StatusTone } from "../src/ui";
import styles from "./playground.module.css";

const MAX_ROWS = 500;
const BATCH = 100;
/** Slow enough to read each row as it comes; "Send 100 readings" is the burst. */
const STREAM_EVERY_MS = 200;
const UNAUTHORIZED = 401;
const GRID_LABELS = { gridName: "Live readings", emptyResult: "Waiting for the first reading" };
const TONES: Readonly<Record<ChannelState, StatusTone>> = {
  idle: "neutral",
  connecting: "neutral",
  open: "success",
  retrying: "warning",
  closed: "neutral",
  failed: "danger",
};

/** Readings that reach a live table through a channel, from a server that lives in the page. */
class ReadingFeed {
  readonly server = new MemoryEventStream();
  readonly channel = new EventChannel({ open: this.server.open });
  readonly table = new LiveTable({
    maxRows: MAX_ROWS,
    columns: [
      { name: "reading", type: "utf8", isNullable: false },
      { name: "value", type: "float64" },
      { name: "read_at", type: "timestamp" },
    ],
  });
  private sent = 0;

  constructor() {
    this.table.open();
    this.channel.onEvent((event) => this.table.append([JSON.parse(event.data) as JsonRow]));
  }

  send(readings: number): void {
    for (let count = 0; count < readings; count += 1) {
      this.sent += 1;
      const reading = `reading-${this.sent}`;
      const value = Math.round(200 + 50 * Math.sin(this.sent / 20)) / 10;
      this.server.emit({ id: reading, data: JSON.stringify({ reading, value, read_at: new Date().toISOString() }) });
    }
  }
}

const feed = new ReadingFeed();

/** A live table and every way its connection can go wrong. */
export function LiveDemo() {
  const { state, lastEventId } = useSyncExternalStore(feed.channel.subscribe, feed.channel.getSnapshot);
  const [isStreaming, setIsStreaming] = useState(false);

  useEffect(() => {
    if (!isStreaming) return;
    const timer = setInterval(() => feed.send(1), STREAM_EVERY_MS);
    return () => clearInterval(timer);
  }, [isStreaming]);

  const toggleStream = () => {
    if (!isStreaming) feed.channel.connect();
    setIsStreaming(!isStreaming);
  };

  return (
    <Panel title="Live data">
      <div className={styles.stack}>
        <div className={styles.row}>
          <Button variant="primary" onClick={toggleStream}>
            {isStreaming ? "Stop the steady stream" : "Start a steady stream"}
          </Button>
          <Button onClick={() => feed.channel.connect()}>Connect</Button>
          <Button onClick={() => feed.channel.close()}>Disconnect</Button>
        </div>
        <StatusBar label="Live connection" tone={TONES[state]} items={[{ label: "State", value: state }]} />
        {/* Outside the live region: a screen reader must not hear every row. */}
        <p className={styles.note}>Last event: {lastEventId ?? "none"}</p>
        {state === "idle" ? (
          <EmptyState title="No readings yet" description="Start a steady stream to see them arrive." />
        ) : (
          <div className={styles.smallGridHost}>
            <ResultsGrid buffer={feed.table} status={{ kind: "complete" }} labels={GRID_LABELS} isFollowing />
          </div>
        )}
        <p className={styles.note}>What the server does:</p>
        <div className={styles.row}>
          <Button onClick={() => feed.send(1)}>Send 1 reading</Button>
          <Button onClick={() => feed.send(BATCH)}>Send {BATCH} readings</Button>
          <Button onClick={() => feed.server.goOffline()}>Cut the network</Button>
          <Button onClick={() => feed.server.goOnline()}>Restore the network</Button>
          <Button onClick={() => feed.server.refuse(UNAUTHORIZED)}>Refuse the credential</Button>
          <Button onClick={() => feed.server.accept()}>Accept the credential</Button>
        </div>
      </div>
    </Panel>
  );
}
