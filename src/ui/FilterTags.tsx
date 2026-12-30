import { useId, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import type { Destination } from "./destination.js";
import { DEFAULT_FILTER_TAGS_LABELS, type FilterTagsLabels } from "./filter-tags-labels.js";
import styles from "./FilterTags.module.css";
import { NavigationControl } from "./NavigationControl.js";

export interface FilterTag {
  readonly key: string;
  readonly name: string;
  /** Drawn before the name and hidden from assistive technology: whatever it says, the name says in words too. */
  readonly mark?: ReactNode;
  /** Set on a tag that was understood but narrows nothing; it says so. */
  readonly isIdle?: boolean;
}

export type FilterTagsProps = Destination<string> & {
  /** Accessible name of the group. */
  readonly label: string;
  readonly tags: readonly FilterTag[];
  readonly labels?: Partial<FilterTagsLabels> | undefined;
};

interface Removal {
  readonly key: string;
  readonly index: number;
}

/**
 * Once a removed tag is gone, hands its focus to the next one, the previous one or the group, unless the focus is
 * already somewhere else.
 */
function useFocusAfterRemoval(tags: readonly FilterTag[]) {
  const groupRef = useRef<HTMLDivElement>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group || !removal || tags.some((tag) => tag.key === removal.key)) return;
    if (document.activeElement === document.body) {
      const controls = group.querySelectorAll<HTMLElement>("[data-tag]");
      (controls[Math.min(removal.index, controls.length - 1)] ?? group).focus();
    }
    // The group outlives its last tag only while it holds the focus.
    if (document.activeElement !== group) setRemoval(null);
  }, [tags, removal]);

  function onBlur(event: FocusEvent<HTMLDivElement>): void {
    if (event.target === event.currentTarget && tags.length === 0) setRemoval(null);
  }

  return { groupRef, onBlur, expectRemoval: setRemoval, isHolding: removal !== null };
}

/** The filters in force, each with the way to remove it; nothing without any. */
export function FilterTags(props: FilterTagsProps) {
  const { label, tags, labels: labelOverrides } = props;
  const labels = { ...DEFAULT_FILTER_TAGS_LABELS, ...labelOverrides };
  const id = useId();
  const { groupRef, onBlur, expectRemoval, isHolding } = useFocusAfterRemoval(tags);
  if (tags.length === 0 && !isHolding) return null;
  return (
    <div ref={groupRef} role="group" aria-label={label} tabIndex={-1} onBlur={onBlur} className={styles.tags}>
      {tags.map((tag, index) => {
        const idleId = tag.isIdle ? `${id}-idle-${index}` : undefined;
        // Choosing a tag removes it: its focus will need another place.
        const destination: Destination<string> = props.hrefOf
          ? props
          : {
              onChoose: (key) => {
                expectRemoval({ key, index });
                props.onChoose(key);
              },
            };
        return (
          <span key={tag.key} className={styles.item}>
            <NavigationControl
              to={tag.key}
              destination={destination}
              data-tag=""
              data-idle={tag.isIdle || undefined}
              aria-label={labels.remove(tag.name)}
              aria-describedby={idleId}
              className={styles.tag}
            >
              {tag.mark === undefined ? null : <span aria-hidden="true">{tag.mark}</span>}
              <span>{tag.name}</span>
              <span aria-hidden="true">×</span>
            </NavigationControl>
            {idleId ? (
              <span id={idleId} className={styles.idle}>
                {labels.idle}
              </span>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}
