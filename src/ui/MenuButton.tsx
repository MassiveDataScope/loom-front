import { Button } from "./Button.js";
import { classNames } from "./class-names.js";
import floating from "./Floating.module.css";
import { Icon } from "./Icon.js";
import styles from "./MenuButton.module.css";
import { MenuItems, type MenuItem } from "./MenuItems.js";
import { useMenuButton } from "./use-menu-button.js";

const CHEVRON_ICON = "M4 6.5 8 10.5l4-4";
const MORE_ICON =
  "M3 8a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0M7.5 8a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0M12 8a.5.5 0 1 0 1 0a.5.5 0 1 0-1 0";

export type { MenuItem };

export interface MenuButtonProps {
  /** The words of the button; with `isIconOnly`, its accessible name. */
  readonly label: string;
  readonly items: readonly MenuItem[];
  /** Draws the button as three dots. */
  readonly isIconOnly?: boolean;
  /** Of the button. */
  readonly className?: string;
  /** Of the button, as a `Tooltip` around this sets it. */
  readonly "aria-describedby"?: string;
}

/** A button that opens a menu of actions, with the keyboard of the ARIA menu button pattern. */
export function MenuButton({
  label,
  items,
  isIconOnly = false,
  className,
  "aria-describedby": describedBy,
}: Readonly<MenuButtonProps>) {
  const { triggerProps, panelProps, choose } = useMenuButton(items);

  return (
    <>
      <Button
        {...triggerProps}
        variant={isIconOnly ? "quiet" : "secondary"}
        aria-label={isIconOnly ? label : undefined}
        aria-describedby={describedBy}
        className={classNames(isIconOnly && styles.iconOnly, className)}
      >
        {isIconOnly ? (
          <Icon path={MORE_ICON} />
        ) : (
          <>
            {label}
            <Icon path={CHEVRON_ICON} />
          </>
        )}
      </Button>
      <div
        {...panelProps}
        role="menu"
        aria-labelledby={triggerProps.id}
        className={classNames(floating.surface, styles.menu)}
      >
        <MenuItems items={items} onChoose={choose} />
      </div>
    </>
  );
}
