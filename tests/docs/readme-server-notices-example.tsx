import { NoticeCenter } from "@massivedatascope/loom-front/core";
import { EventNotices, type ServerEventSource, type SystemNotifier } from "@massivedatascope/loom-front/live";
import { Button } from "@massivedatascope/loom-front/ui";

export const notices = new NoticeCenter();

export function announceJobs(channel: ServerEventSource, system: SystemNotifier) {
  return new EventNotices({
    channel,
    center: notices,
    system,
    toNotice: (event) => {
      if (event.type !== "job.finished") return null;
      const job = JSON.parse(event.data) as { id: string; name: string };
      return {
        key: `job-${job.id}`,
        tone: "success",
        title: `${job.name} has finished`,
        systemText: "A job has finished", // It may show on a locked screen: no names.
      };
    },
    onProblem: (problem) => console.error(problem),
  });
}

export function AllowNotifications({ system }: { system: SystemNotifier }) {
  return <Button onClick={() => system.requestPermission()}>Notify me outside this page</Button>;
}
