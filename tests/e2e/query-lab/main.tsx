import { startTransition, StrictMode, useState, ViewTransition } from "react";
import { createRoot } from "react-dom/client";
import { QueryStore, QueryStoreProvider, QueryView, useRead, type Read } from "../../../src/query";
import "./lab.css";

/** A page where nothing else moves: any other update would make React run the effects a transition holds back. */
const detail: Read<string> = {
  key: ["detail"],
  load: () => {
    performance.mark("query-lab:request");
    return new Promise((resolve) => setTimeout(() => resolve("the detail"), 80));
  },
};

function Detail() {
  return <QueryView query={useRead(detail)}>{(value) => <p>{value}</p>}</QueryView>;
}

function Lab() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button onClick={() => startTransition(() => setIsOpen(true))}>Open</button>
      <ViewTransition key={isOpen ? "detail" : "none"}>
        <div>{isOpen ? <Detail /> : <p>Nothing open.</p>}</div>
      </ViewTransition>
    </>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("The lab needs a #root element");
createRoot(root).render(
  <StrictMode>
    <QueryStoreProvider store={new QueryStore()}>
      <Lab />
    </QueryStoreProvider>
  </StrictMode>,
);
