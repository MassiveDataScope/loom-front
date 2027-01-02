# Menus, panels, tips and copying

Use this for a menu of actions, a panel, a tip, a copy button or a modal dialog. Import `MenuButton`, `Popover`, `Tooltip`, `CopyButton` and `Dialog` from `@massivedatascope/loom-front/ui`.

See it in the playground: run `npm run playground` and open `#popovers`.

Four pieces of `ui` on the native `popover` attribute. A panel opens in the browser's top layer, below its button or
above it when there is no room, aligned with its start in either text direction, never outside the window, and
without portals or `z-index`.

<!-- readme-popovers-example:start -->

```tsx
import { Button, CopyButton, MenuButton, Popover, Tooltip } from "@massivedatascope/loom-front/ui";

export function RowActions({ id, onDelete }: { id: string; onDelete: () => void }) {
  return (
    <>
      <CopyButton text={id} label="Copy" name="Copy the order id" />
      <MenuButton
        label="Order actions"
        isIconOnly
        items={[
          { key: "open", label: "Open", href: `/orders/${id}` },
          { key: "delete", label: "Delete", isDangerous: true, onChoose: onDelete },
        ]}
      />
      <Popover label="About" title="About this order">
        <p>Order {id}</p>
      </Popover>
      <Tooltip text="Reads the order again">
        <Button>Refresh</Button>
      </Tooltip>
    </>
  );
}
```

<!-- readme-popovers-example:end -->

| Piece        | What it is                                                                | Keyboard                                                                                         |
| ------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `MenuButton` | a menu of actions (`onChoose`) and destinations (`href`, real links)      | Enter, Space or ↓ open on the first item, ↑ on the last; arrows, Home, End, letters; Escape, Tab |
| `Popover`    | a button that discloses a panel with any content, as a non-modal dialog   | the panel takes the focus; Escape gives it back; Tab out closes it                               |
| `Tooltip`    | a short text that describes one control, on `aria-describedby`            | shows with the keyboard's focus; Escape closes it                                                |
| `CopyButton` | copies `text` and says whether it could, on itself and to a screen reader | a button                                                                                         |

- A `Tooltip` is not the name of its control, holds only text and does not show on touch: put nothing a person needs
  in it. Its child must be one focusable element that passes `aria-describedby` on.
- `MenuButton`, `Popover` and `CopyButton` pass `aria-describedby` to their button, so a `Tooltip` can go around any
  of them, such as a menu button that is an icon alone.
- Escape closes only the menu, panel or tip, not a `Dialog` around it.
- `CopyButton` uses `navigator.clipboard`, which a page only has over HTTPS or on localhost; pass `copy` to use
  something else. It never says "Copied" for a copy that failed. Its `name` should contain its `label`.
- In jsdom, which has no `popover` API, a test that opens one, or an `AccountMenu`, has to stub
  `togglePopover` and `ResizeObserver`.

## A modal dialog

`Dialog` is the native `<dialog>` opened with `showModal`: it sits in the top layer, keeps the focus inside and makes
the rest of the page inert. When it closes, the focus goes back to what had it. To ask for a confirmation, use
`ConfirmDialog` ([Forms and dates](forms.md)).

<!-- readme-dialog-example:start -->

```tsx
import { Button, Dialog } from "@massivedatascope/loom-front/ui";
import { useId, useState } from "react";

export function AboutOrder({ id }: { id: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const titleId = useId();
  const close = () => setIsOpen(false);
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>Details</Button>
      <Dialog open={isOpen} titleId={titleId} onClose={close}>
        <h2 id={titleId}>Order {id}</h2>
        <p>Shipped on Monday.</p>
        <Button onClick={close}>Close</Button>
      </Dialog>
    </>
  );
}
```

<!-- readme-dialog-example:end -->

- `open`, `titleId` (the id of the element that names it) and `onClose` are required. Its children are drawn only while
  it is open.
- Escape, a press outside it and Android's back gesture call `onClose`. They never close it by
  themselves: keep `open` true and it stays. A `<form method="dialog">` inside would close it without a word to the
  host, so close it with `onClose` instead.
- Escape is left to what is inside when that calls `preventDefault`, is composing text, is a search field with text to
  empty, or is an open popover that Escape closes.
- `anchor` is `center` (the default), `corner` (bottom left) or `corner-end` (bottom right). `size`
  (`{ width, height }`) fixes the box, which otherwise fits its content; `className` styles it.

## Words

What `labels` replaces, with its default. A key that is a function is shown with a sample call.

`CopyButton`, `DEFAULT_COPY_LABELS`:

<!-- DEFAULT_COPY_LABELS:start -->

| Key      | Default          |
| -------- | ---------------- |
| `copied` | `Copied`         |
| `failed` | `Could not copy` |

<!-- DEFAULT_COPY_LABELS:end -->
