import { NoticeCenter } from "@massivedatascope/loom-front/core";
import { Button, NoticeRegion } from "@massivedatascope/loom-front/ui";

export const notices = new NoticeCenter();

export function App() {
  return (
    <>
      <Button onClick={() => notices.notify({ tone: "success", title: "Export ready" })}>Export</Button>
      <NoticeRegion center={notices} />
    </>
  );
}
