import type { Destination } from "./destination.js";
import styles from "./FacetList.module.css";
import { NavigationControl } from "./NavigationControl.js";

export interface FacetOption {
  readonly key: string;
  readonly label: string;
  /** How many results the option leaves; at 0 it cannot be chosen unless it already is. */
  readonly count?: number;
}

export type FacetListProps = Destination<string | null> & {
  /** Accessible name of the list. */
  readonly label: string;
  readonly options: readonly FacetOption[];
  /** The choice that narrows nothing, shown first and picked as `null`. */
  readonly all?: Pick<FacetOption, "label" | "count">;
  readonly selected: string | null;
};

/** One choice among several that narrow a list: a navigation of links, or a group of buttons. */
export function FacetList(props: FacetListProps) {
  const { label, options, all, selected } = props;
  const choices = all ? [{ ...all, key: null }, ...options] : options;
  const list = (
    <ul className={styles.list}>
      {choices.map((choice) => {
        const isSelected = choice.key === selected;
        return (
          // No option can have the empty key `all` takes here.
          <li key={choice.key ?? ""}>
            <NavigationControl
              to={choice.key}
              destination={props}
              isSelected={isSelected}
              isDisabled={choice.count === 0 && !isSelected}
              className={styles.choice}
            >
              <span>{choice.label}</span>{" "}
              {choice.count === undefined ? null : <span className={styles.count}>{choice.count}</span>}
            </NavigationControl>
          </li>
        );
      })}
    </ul>
  );
  return props.hrefOf ? (
    <nav aria-label={label}>{list}</nav>
  ) : (
    <div role="group" aria-label={label}>
      {list}
    </div>
  );
}
