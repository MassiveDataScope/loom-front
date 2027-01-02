# Building blocks

Use this for the small pieces a screen is made of. Import `ButtonLink`, `EmptyState`, `Icon`, `Panel`, `Progress`,
`Tabs`, `TabPanel`, `StatusBar`, `TypeBadge`, `Column` and `ColumnType` from `@massivedatascope/loom-front/ui`.

<!-- readme-building-blocks-example:start -->

```tsx
import {
  ButtonLink,
  Column,
  ColumnType,
  EmptyState,
  Icon,
  Panel,
  Progress,
  StatusBar,
  TabPanel,
  Tabs,
  TypeBadge,
} from "@massivedatascope/loom-front/ui";
import { useState } from "react";

const TABS = [
  { id: "parts", label: "Parts" },
  { id: "history", label: "History" },
];
const PLUS = "M8 3v10M3 8h10";
const stock = new Column("stock", ColumnType.parse("int64"));

export function Warehouse({ isLoading, parts }: { isLoading: boolean; parts: number }) {
  const [tab, setTab] = useState("parts");
  return (
    <Panel
      title="Warehouse"
      actions={
        <ButtonLink href="/parts/new" variant="primary">
          <Icon path={PLUS} /> New part
        </ButtonLink>
      }
    >
      <Tabs idPrefix="warehouse" label="Warehouse views" tabs={TABS} selected={tab} onSelect={setTab} />
      <TabPanel idPrefix="warehouse" tab={tab}>
        {isLoading ? <Progress label="Loading parts" /> : null}
        {!isLoading && parts === 0 ? <EmptyState title="No parts yet" description="Add the first one." /> : null}
        <p>
          <TypeBadge family={stock.type.family} /> {stock.name}: {stock.type.text}
        </p>
      </TabPanel>
      <StatusBar label="Warehouse status" tone="success" items={[{ label: "Parts", value: String(parts) }]} />
    </Panel>
  );
}
```

<!-- readme-building-blocks-example:end -->

| Piece               | What it is                                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `ButtonLink`        | a link that looks like a button (`href`, `variant`), so a person can open it in a new tab or copy its address                                  |
| `Panel`             | a region named by its `title`, with optional `actions`; `isFlush` lays the content edge to edge                                                |
| `Tabs` + `TabPanel` | a tab list with one tab stop: arrows (mirrored right to left), Home and End move and select; both take the same `idPrefix`, unique on the page |
| `Progress`          | a progress bar of unknown length, named by `label`                                                                                             |
| `EmptyState`        | a `title` and an optional `description` where there is nothing to show                                                                         |
| `StatusBar`         | a polite live region of `items` (`label`, `value`), with a `tone`: `neutral`, `success`, `warning` or `danger`                                 |
| `Icon`              | your SVG `path` on a 16 by 16 grid, drawn as a stroke in the current colour                                                                    |
| `TypeBadge`         | the mark of a type family, `filled` or `plain`                                                                                                 |
| `ColumnType`        | `ColumnType.parse` reads a type as pyarrow or Arrow JS spell it and gives its `family`                                                         |
| `Column`            | a name and a `ColumnType`, with `isIdentifier` and the `alignment` it reads best in                                                            |

- `Icon` and `TypeBadge` are hidden from assistive technology: say in text what they mean, such as the name of the
  control that holds an icon or the type beside a badge. Render only the selected `TabPanel`.
- A type `ColumnType` does not know is `nested`. A column whose name is `id` or ends in `_id`, `_key` or `_code` is an
  identifier; other integers and decimals align to the end.

## Buttons

`Button` and `ButtonLink` take a `variant`, from the loudest to the softest:

| `variant`   | Use it for                                                                  |
| ----------- | --------------------------------------------------------------------------- |
| `primary`   | the main action, one in each place: filled                                  |
| `secondary` | any other action: outlined; the one you get without a `variant`             |
| `quiet`     | what should not compete, such as discarding or clearing: no visible outline |
| `danger`    | what destroys or cancels: outlined in the danger colour                     |

Two states of a `Button` have a look of their own:

- `aria-pressed="true"` makes it a toggle that is on, with a 2 px ink line. Set `aria-pressed` on every button of the
  group, `false` included, and use `secondary` or `quiet`: a pressed button looks the same whatever its variant.
- `isBusy` shows a ring while its action is under way, still when the person asks for less motion. It ignores the
  press and keeps the focus. Draw no spinner of your own inside it.

Neither changes the button's size. `disabled` is for what cannot be done at all.
