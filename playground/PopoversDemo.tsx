import { useState } from "react";
import { Button, CopyButton, MenuButton, Panel, Popover, Tooltip } from "../src/ui";
import styles from "./playground.module.css";

/** The menu, the panel, the tip and the copy button, as a product's header or row would hold them. */
export function PopoversDemo() {
  const [chosen, setChosen] = useState("nothing yet");
  const items = [
    { key: "rename", label: "Rename", onChoose: () => setChosen("Rename") },
    { key: "docs", label: "Open the documentation", href: "#docs" },
    { key: "archive", label: "Archive", isDisabled: true, onChoose: () => setChosen("Archive") },
    { key: "delete", label: "Delete", isDangerous: true, onChoose: () => setChosen("Delete") },
  ];

  return (
    <Panel title="Menus, panels, tips and copying">
      <div className={styles.row}>
        <MenuButton label="Actions" items={items} />
        <MenuButton label="More actions" isIconOnly items={items} />
        <Popover label="About" title="About this order">
          <p>Order ord-7, placed last week.</p>
          <Button>Refresh it</Button>
        </Popover>
        <Tooltip text="Reads the order again">
          <Button>Refresh</Button>
        </Tooltip>
        <CopyButton text="ord-7" label="Copy" name="Copy the order id" />
      </div>
      <p>Chosen: {chosen}</p>
    </Panel>
  );
}
