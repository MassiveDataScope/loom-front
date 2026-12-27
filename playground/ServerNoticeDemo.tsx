import { useEffect, useState } from "react";
import type { NoticeCenter } from "../src/core";
import { EventChannel, EventNotices, WebSystemNotifier, type EventNotice, type ServerEvent } from "../src/live";
import { MemoryEventStream } from "../src/testing";
import { Button, Panel } from "../src/ui";
import styles from "./playground.module.css";

const REPEATS = 10;
const TIME_TO_LEAVE_MS = 5_000;

/** The jobs a server in the page tells of, turned into notices. */
class JobFeed {
  readonly system = new WebSystemNotifier();
  private readonly server = new MemoryEventStream();
  private readonly channel = new EventChannel({ open: this.server.open });
  private finished = 0;

  constructor(center: NoticeCenter, onProblem: () => void) {
    new EventNotices({ channel: this.channel, center, system: this.system, toNotice: JobFeed.toNotice, onProblem });
  }

  connect(): () => void {
    this.channel.connect();
    return () => this.channel.close();
  }

  /** The events carry no id, so only the notice's key tells a repeated one. */
  finishJob(times = 1): void {
    this.finished += 1;
    const data = JSON.stringify({ job: `Job ${this.finished}` });
    for (let count = 0; count < times; count += 1) this.server.emit({ data });
  }

  sendUnreadable(): void {
    this.server.emit({ data: "not JSON" });
  }

  private static toNotice({ data }: ServerEvent): EventNotice {
    const { job } = JSON.parse(data) as { job: string };
    return { key: job, tone: "success", title: `${job} has finished`, systemText: "A job has finished" };
  }
}

export interface ServerNoticeDemoProps {
  /** The centre the page's one `NoticeRegion` shows. */
  readonly center: NoticeCenter;
}

/** Notices that come from a server, inside the page and, once allowed, outside it. */
export function ServerNoticeDemo({ center }: ServerNoticeDemoProps) {
  const [problems, setProblems] = useState(0);
  const [feed] = useState(() => new JobFeed(center, () => setProblems((count) => count + 1)));
  const [permission, setPermission] = useState(feed.system.permission);
  useEffect(() => feed.connect(), [feed]);

  return (
    <Panel title="Notices from the server">
      <div className={styles.row}>
        <Button onClick={() => feed.finishJob()}>Finish a job</Button>
        <Button onClick={() => feed.finishJob(REPEATS)}>Finish the same job {REPEATS} times</Button>
        <Button onClick={() => window.setTimeout(() => feed.finishJob(), TIME_TO_LEAVE_MS)}>
          Finish a job in 5 seconds
        </Button>
        <Button onClick={() => feed.sendUnreadable()}>Send an event it cannot read</Button>
        <Button onClick={async () => setPermission(await feed.system.requestPermission())}>
          Allow desktop notifications
        </Button>
      </div>
      <p>Desktop notifications: {permission}</p>
      <p>Events not understood: {problems}</p>
    </Panel>
  );
}
