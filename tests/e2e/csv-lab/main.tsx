import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CsvDemo } from "../../../playground/CsvDemo";
import "../../../src/ui/tokens.css";

/** The playground's CSV section alone, to be built and served under a strict content security policy. */
const root = document.getElementById("root");
if (!root) throw new Error("The lab needs a #root element");
createRoot(root).render(
  <StrictMode>
    <main>
      <h1>CSV lab</h1>
      <CsvDemo />
    </main>
  </StrictMode>,
);
