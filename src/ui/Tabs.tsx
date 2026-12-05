import { useRef, type KeyboardEvent, type ReactNode } from "react";
import styles from "./Tabs.module.css";

export interface TabItem {
  readonly id: string;
  readonly label: string;
  /** Drawn before the label and hidden from assistive technology: whatever it says, the label says in words too. */
  readonly mark?: ReactNode;
}

export interface TabsProps {
  /** Unique on the page, shared with this list's `TabPanel`: it keeps two tab lists' DOM ids apart. */
  readonly idPrefix: string;
  /** Accessible name of the tab list. */
  readonly label: string;
  readonly tabs: readonly TabItem[];
  readonly selected: string;
  onSelect(id: string): void;
}

const tabDomId = (idPrefix: string, id: string) => `${idPrefix}-tab-${id}`;
const panelDomId = (idPrefix: string, id: string) => `${idPrefix}-tabpanel-${id}`;

/** A tab list with one tab stop: arrows, Home and End move and select, as the ARIA pattern asks. */
export function Tabs({ idPrefix, label, tabs, selected, onSelect }: TabsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const current = tabs.findIndex((tab) => tab.id === selected);
    const last = tabs.length - 1;
    const targets: Record<string, number> = {
      ArrowRight: current === last ? 0 : current + 1,
      ArrowLeft: current === 0 ? last : current - 1,
      Home: 0,
      End: last,
    };
    const next = tabs[targets[event.key] ?? -1];
    if (!next) return;
    event.preventDefault();
    onSelect(next.id);
    listRef.current?.querySelector<HTMLElement>(`#${CSS.escape(tabDomId(idPrefix, next.id))}`)?.focus();
  }

  return (
    <div ref={listRef} role="tablist" aria-label={label} className={styles.list} onKeyDown={onKeyDown}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          id={tabDomId(idPrefix, tab.id)}
          type="button"
          role="tab"
          aria-selected={tab.id === selected}
          aria-controls={panelDomId(idPrefix, tab.id)}
          tabIndex={tab.id === selected ? 0 : -1}
          className={styles.tab}
          onClick={() => onSelect(tab.id)}
        >
          {tab.mark !== undefined ? <span aria-hidden="true">{tab.mark}</span> : null}
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export interface TabPanelProps {
  /** The same `idPrefix` as its `Tabs`. */
  readonly idPrefix: string;
  readonly tab: string;
  readonly children: ReactNode;
  readonly className?: string;
}

/** The panel of the selected tab; render only the selected one. */
export function TabPanel({ idPrefix, tab, children, className }: TabPanelProps) {
  return (
    <div id={panelDomId(idPrefix, tab)} role="tabpanel" aria-labelledby={tabDomId(idPrefix, tab)} className={className}>
      {children}
    </div>
  );
}
