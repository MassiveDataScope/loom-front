import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/ui/tokens.css";
import "./brands/massivedata.css";
import "./brands/invented.css";
import { NOTICE_TONES, NoticeCenter } from "../src/core";
import {
  Button,
  EmptyState,
  LocalStoragePreferenceStore,
  NoticeRegion,
  Panel,
  Progress,
  StatusBar,
  TabPanel,
  Tabs,
  ThemePreference,
  type Theme,
} from "../src/ui";
import { ChartDemo } from "./ChartDemo";
import { ChoiceGroup } from "./ChoiceGroup";
import { CsvDemo } from "./CsvDemo";
import { ErrorsDemo } from "./ErrorsDemo";
import { FormsDemo } from "./FormsDemo";
import { GridDemo } from "./GridDemo";
import { ListingDemo } from "./ListingDemo";
import { LiveDemo } from "./LiveDemo";
import { NoticeDemo } from "./NoticeDemo";
import { PopoversDemo } from "./PopoversDemo";
import { QueryDemo } from "./QueryDemo";
import { ServerNoticeDemo } from "./ServerNoticeDemo";
import { SessionDemo } from "./session/SessionDemo";
import { SourceDemo } from "./SourceDemo";
import styles from "./playground.module.css";

const THEME_OPTIONS: readonly Theme[] = ["system", "light", "dark"];
const BRANDS = ["Neutral", "MassiveData", "Invented"] as const;
const TABS = [
  { id: "data", label: "Data" },
  { id: "distribution", label: "Distribution" },
  { id: "history", label: "History" },
];
const themePreference = new ThemePreference(new LocalStoragePreferenceStore());
const ROOM_FOR_A_NOTICE_OF_EACH_TONE = NOTICE_TONES.length;
const notices = new NoticeCenter({ maxVisible: ROOM_FOR_A_NOTICE_OF_EACH_TONE });

function ButtonsDemo() {
  return (
    <Panel title="Buttons" actions={<Button>Panel action</Button>}>
      <div className={styles.row}>
        <Button variant="primary">Run query</Button>
        <Button>Secondary</Button>
        <Button variant="danger">Cancel</Button>
        <Button variant="primary" disabled>
          Disabled
        </Button>
      </div>
    </Panel>
  );
}

/** The page's brand and theme, which apply to the whole document. */
function Toolbar() {
  const [theme, setTheme] = useState<Theme>(() => themePreference.load());
  const [brand, setBrand] = useState<(typeof BRANDS)[number]>("Neutral");
  return (
    <div className={styles.toolbar}>
      <h1 className={styles.heading}>loom-front playground</h1>
      <ChoiceGroup
        label="Brand"
        choices={BRANDS}
        chosen={brand}
        onChoose={(choice) => {
          // The attribute each brand's style sheet is scoped to; the library's own look matches none.
          document.documentElement.dataset.brand = choice.toLowerCase();
          setBrand(choice);
        }}
      />
      <ChoiceGroup
        label="Theme"
        choices={THEME_OPTIONS}
        chosen={theme}
        onChoose={(choice) => {
          themePreference.apply(choice);
          setTheme(choice);
        }}
      />
    </div>
  );
}

function TabsDemo() {
  const [tab, setTab] = useState("data");
  return (
    <Panel title="Tabs">
      <Tabs idPrefix="sections" label="Table sections" tabs={TABS} selected={tab} onSelect={setTab} />
      <TabPanel idPrefix="sections" tab={tab}>
        <p>Content of the {tab} tab.</p>
      </TabPanel>
    </Panel>
  );
}

function StatusDemo() {
  return (
    <Panel title="Status and progress">
      <div className={styles.stack}>
        <StatusBar label="Idle status" items={[{ label: "State", value: "idle" }]} />
        <StatusBar
          label="Completed status"
          tone="success"
          items={[
            { label: "State", value: "completed" },
            { label: "Rows", value: "100,000" },
            { label: "Bytes", value: "12.4 MiB" },
            { label: "orders", value: "v4" },
          ]}
        />
        <StatusBar
          label="Truncated status"
          tone="warning"
          items={[{ label: "State", value: "truncated at 100,000 rows" }]}
        />
        <StatusBar label="Failed status" tone="danger" items={[{ label: "State", value: "failed" }]} />
        <Progress label="Running query" />
      </div>
    </Panel>
  );
}

function EmptyStateDemo() {
  return (
    <Panel title="Empty state">
      <EmptyState title="No results yet" description="Run a query to see rows here." />
    </Panel>
  );
}

/** Closed until asked for: a second grid on the page would be in the way of the first one's. */
function Listing() {
  const [isShown, setIsShown] = useState(false);
  return (
    <>
      <div className={styles.row}>
        <Button aria-pressed={isShown} onClick={() => setIsShown(!isShown)}>
          Listing screen
        </Button>
      </div>
      {isShown ? <ListingDemo /> : null}
    </>
  );
}

/** Every section of the page, in order: a new one is one line here. */
const SECTIONS = [
  { id: "grid", title: "Grid", content: <GridDemo /> },
  { id: "sources", title: "Sources", content: <SourceDemo /> },
  { id: "csv", title: "CSV and roles", content: <CsvDemo /> },
  { id: "live", title: "Live", content: <LiveDemo /> },
  { id: "queries", title: "Queries", content: <QueryDemo /> },
  { id: "listing", title: "Listing", content: <Listing /> },
  { id: "forms", title: "Forms", content: <FormsDemo /> },
  { id: "charts", title: "Charts", content: <ChartDemo /> },
  { id: "notices", title: "Notices", content: <NoticeDemo center={notices} /> },
  { id: "server-notices", title: "Server notices", content: <ServerNoticeDemo center={notices} /> },
  { id: "session", title: "Session", content: <SessionDemo /> },
  { id: "tabs", title: "Tabs", content: <TabsDemo /> },
  { id: "buttons", title: "Buttons", content: <ButtonsDemo /> },
  { id: "popovers", title: "Menus and tips", content: <PopoversDemo /> },
  { id: "status", title: "Status", content: <StatusDemo /> },
  { id: "errors", title: "Errors", content: <ErrorsDemo /> },
  { id: "empty-state", title: "Empty state", content: <EmptyStateDemo /> },
];

/** One link to each section, so that a guide can point at one. */
function Contents() {
  return (
    <nav aria-label="Contents">
      <ul className={styles.contents}>
        {SECTIONS.map(({ id, title }) => (
          <li key={id}>
            <a href={`#${id}`}>{title}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Playground() {
  // The browser looks for the address's anchor before React has drawn the section it names.
  useEffect(() => {
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);

  return (
    <main className={styles.page}>
      <Toolbar />
      <Contents />
      {SECTIONS.map(({ id, content }) => (
        <div key={id} id={id} className={styles.section}>
          {content}
        </div>
      ))}
      <NoticeRegion center={notices} />
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("The playground needs a #root element");
createRoot(root).render(
  <StrictMode>
    <Playground />
  </StrictMode>,
);
