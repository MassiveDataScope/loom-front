import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, CopyButton, Dialog, MenuButton, Popover, Tooltip, type MenuItem } from "../../../src/ui";
import "../../../src/ui/tokens.css";
import "./lab.css";

/** The four pieces in the middle of a page, at the corners of its window and inside a dialog. */
function Lab() {
  const [chosen, setChosen] = useState("nothing");
  const [isDialogOpen, setDialogOpen] = useState(false);
  const items: MenuItem[] = [
    { key: "rename", label: "Rename", onChoose: () => setChosen("Rename") },
    { key: "docs", label: "Documentation", href: "#docs" },
    { key: "archive", label: "Archive", isDisabled: true, onChoose: () => setChosen("Archive") },
    { key: "delete", label: "Delete", isDangerous: true, onChoose: () => setChosen("Delete") },
  ];
  const trio = (place: string) => (
    <>
      <MenuButton label={`${place} actions`} items={items} />
      <Popover label={`${place} filters`} title="Filter the list">
        <label>
          Name <input />
        </label>
      </Popover>
      <Tooltip text="Keeps your changes for later, in this browser only">
        <Button>{`${place} save`}</Button>
      </Tooltip>
    </>
  );

  return (
    <main>
      <h1>Popover lab</h1>
      {/* Above the buttons, so that no panel opens over it, whatever the font's width. */}
      <label>
        Before <input />
      </label>
      {trio("Page")}
      <label>
        After <input />
      </label>
      <Tooltip text="What can be done with this order">
        <MenuButton label="Order actions" isIconOnly items={items} />
      </Tooltip>
      <CopyButton text="ord-7" label="Copy" name="Copy the order id" />
      <p>Chosen: {chosen}</p>
      <p id="docs">The documentation.</p>
      <Button onClick={() => setDialogOpen(true)}>Open dialog</Button>
      <Dialog open={isDialogOpen} titleId="dialog-title" onClose={() => setDialogOpen(false)}>
        <h2 id="dialog-title">A dialog</h2>
        {trio("Dialog")}
      </Dialog>
      {["top start", "top end", "bottom start", "bottom end"].map((corner) => (
        <div key={corner} className={`corner ${corner}`}>
          <MenuButton label={`At ${corner}`} items={items} />
        </div>
      ))}
    </main>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("The lab needs a #root element");
createRoot(root).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
);
