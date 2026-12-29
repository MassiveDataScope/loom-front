import { StrictMode, useState } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button, Dialog } from "../../../src/ui";
import "../../../src/ui/tokens.css";

/** A host that is asked to close and stays open. */
function Stubborn() {
  const [isOpen, setIsOpen] = useState(false);
  const [asked, setAsked] = useState(0);
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>Open stubborn</Button>
      <Dialog open={isOpen} titleId="stubborn" onClose={() => setAsked((count) => count + 1)}>
        <h2 id="stubborn">Stubborn</h2>
        <p>Asked to close: {asked}</p>
        <Button onClick={() => setIsOpen(false)}>Done</Button>
      </Dialog>
    </>
  );
}

/** Stubborn too, with a popover that no Escape closes: it must not give the key back to the browser. */
function WithNote() {
  const [isOpen, setIsOpen] = useState(false);
  const [asked, setAsked] = useState(0);
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>Open with note</Button>
      <Dialog open={isOpen} titleId="noted" onClose={() => setAsked((count) => count + 1)}>
        <h2 id="noted">Noted</h2>
        <p>Asked to close: {asked}</p>
        <Button popoverTarget="note">Show note</Button>
        <div id="note" popover="manual">
          A note that stays
        </div>
      </Dialog>
    </>
  );
}

function Searching() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>Open search</Button>
      <Dialog open={isOpen} titleId="searching" onClose={() => setIsOpen(false)}>
        <h2 id="searching">Searching</h2>
        <input type="search" aria-label="Find" />
      </Dialog>
    </>
  );
}

function WithPopover() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>Open with help</Button>
      <Dialog open={isOpen} titleId="helped" onClose={() => setIsOpen(false)}>
        <h2 id="helped">Helped</h2>
        <Button popoverTarget="help">Help</Button>
        <div id="help" popover="auto">
          What this is for
        </div>
      </Dialog>
    </>
  );
}

function Nested() {
  const [isOuterOpen, setIsOuterOpen] = useState(false);
  const [isInnerOpen, setIsInnerOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setIsOuterOpen(true)}>Open outer</Button>
      <Dialog open={isOuterOpen} titleId="outer" onClose={() => setIsOuterOpen(false)}>
        <h2 id="outer">Outer</h2>
        <Button onClick={() => setIsInnerOpen(true)}>Open inner</Button>
        <Dialog open={isInnerOpen} titleId="inner" onClose={() => setIsInnerOpen(false)}>
          <h2 id="inner">Inner</h2>
          <Button>Inside</Button>
        </Dialog>
      </Dialog>
    </>
  );
}

/** An inner dialog the page has elsewhere: React still sends its keys up to the outer one. */
function Portalled() {
  const [isOuterOpen, setIsOuterOpen] = useState(false);
  const [isInnerOpen, setIsInnerOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setIsOuterOpen(true)}>Open base</Button>
      <Dialog open={isOuterOpen} titleId="base" onClose={() => setIsOuterOpen(false)}>
        <h2 id="base">Base</h2>
        <Button onClick={() => setIsInnerOpen(true)}>Open portalled</Button>
        {createPortal(
          <Dialog open={isInnerOpen} titleId="portalled" onClose={() => setIsInnerOpen(false)}>
            <h2 id="portalled">Portalled</h2>
            <Button popoverTarget="tips">Tips</Button>
            <div id="tips" popover="auto">
              Tips for this
            </div>
          </Dialog>,
          document.body,
        )}
      </Dialog>
    </>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("The lab needs a #root element");
createRoot(root).render(
  <StrictMode>
    <main>
      <h1>Dialog lab</h1>
      <Stubborn />
      <WithPopover />
      <WithNote />
      <Searching />
      <Nested />
      <Portalled />
    </main>
  </StrictMode>,
);
