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
