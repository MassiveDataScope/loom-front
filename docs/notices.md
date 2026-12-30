# Notices

Use this to tell a person that something has finished or failed. Import `NoticeCenter` from `@massivedatascope/loom-front/core`; `NoticeRegion` from `@massivedatascope/loom-front/ui`; and `EventNotices` and `WebSystemNotifier` from `@massivedatascope/loom-front/live`.

See it in the playground: run `npm run playground` and open `#notices` and `#server-notices`.

A notice tells the user that something has finished or failed, without taking focus away. The product decides
which events to announce and with what text: the library ships no notice text and never raises notices on its own.

<!-- readme-notices-example:start -->

```tsx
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
```

<!-- readme-notices-example:end -->

This block is `tests/docs/readme-notices-example.tsx`, which `tests/docs/readme-notices-example.test.tsx` mounts
and checks.

- **The center.** `NoticeCenter` owns the queue. It does not need React: create it once where the product is
  composed, and any code can call `notify`, `dismiss` or `clear`. Calling `notify` with an `id` already in the
  queue updates that notice in place.
- **One region per center.** Mount `NoticeRegion` once, before the first notice. A second region on the same
  center renders nothing, and takes over if the first one unmounts.
- **Tones and expiry.** `info` and `success` notices dismiss themselves after 6 s (`defaultDurationMs` or
  `durationMs`, never less than 5 s). `warning`, `error` and any notice with an action stay until someone closes
  them. Only `error` interrupts the screen reader.
- **Time to read.** The timer pauses while the pointer or focus is in the region, while the tab is hidden, while a
  modal dialog is open, and while no region is mounted. A notice that arrives while a modal dialog is open waits
  and appears once the dialog closes.
- **Limit.** At most `maxVisible` notices are shown (3 by default). The rest wait and appear in order.
- **Keyboard.** `F8` on its own, without Ctrl, Alt or Meta and with no modal dialog open, moves focus to the most
  recent notice (change it with the `hotkey` prop). `Escape` closes the focused notice and does not reach the
  page's shortcuts. When a notice closes, focus moves to the next notice or returns to where it was.
- **Mobile.** The region keeps clear of the device's safe area (the notch, the home indicator), and never sits
  closer to the edges than usual. For the browser to report those insets, the host page must declare
  `viewport-fit=cover`:
  `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">`. Without it the insets
  are 0 and the region behaves as on desktop. Where the pointer is a finger (`pointer: coarse`), the close button
  and the action are at least 44 px (`--nt-size-touch`).
- **Action.** `action: { label, onSelect }` adds a button. Activating it calls `onSelect` and closes the notice;
  if `onSelect` throws, the notice stays open.

The region's labels default to English (`DEFAULT_NOTICE_LABELS`) and are replaced with the `labels` prop:
`region` ("Notifications"), `close` ("Close"), `tones` (the name of each tone) and `announce`, the function that
composes what the screen reader hears ("tone: title. detail" by default), because word order and punctuation
change from language to language:

```tsx
<NoticeRegion
  center={notices}
  labels={{
    region: t("notices.region"),
    close: t("notices.close"),
    tones: { info: t("tone.info"), success: t("tone.success"), warning: t("tone.warning"), error: t("tone.error") },
    announce: (tone, title, detail) =>
      detail === undefined
        ? t("notices.announce", { tone, title })
        : t("notices.announceWithDetail", { tone, title, detail }),
  }}
/>
```

## Notices from the server

`EventNotices` (`live`) turns the events of a channel into notices. The product writes the text, or answers `null` when
an event deserves none:

<!-- readme-server-notices-example:start -->

```tsx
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
```

<!-- readme-server-notices-example:end -->

This block is `tests/docs/readme-server-notices-example.tsx`, which its test runs. In the browser, `channel` is an
`EventChannel` and `system` a `WebSystemNotifier`.

- **Once.** The same `key`, or the same event `id` when there is no key, does not notify twice in a page, even if the
  first notice was closed. The last 1000 are remembered: an older one may notify again.
- **Errors.** If `toNotice` throws, the error goes to `onProblem` and the channel goes on.
- **Outside the page.** A notification of the operating system shows only with a `systemText`, with permission and while
  the page is hidden. Nothing asks for permission on its own: call `requestPermission()` from a click. Clicking the
  notification brings back the page that raised it, and never opens an address the server sent.
- **Where it cannot.** `permission` is `unavailable` without HTTPS and in browsers that lack it. Chrome on Android
  refuses this kind of notification, so there the notice shows only inside the page.

## Words

What `labels` replaces, with its default. A key that is a function is shown with a sample call.

`NoticeRegion`, `DEFAULT_NOTICE_LABELS`:

<!-- DEFAULT_NOTICE_LABELS:start -->

| Key                                   | Default               |
| ------------------------------------- | --------------------- |
| `region`                              | `Notifications`       |
| `close`                               | `Close`               |
| `tones.info`                          | `Info`                |
| `tones.success`                       | `Success`             |
| `tones.warning`                       | `Warning`             |
| `tones.error`                         | `Error`               |
| `announce("Info", "Saved", "3 rows")` | `Info: Saved. 3 rows` |

<!-- DEFAULT_NOTICE_LABELS:end -->
