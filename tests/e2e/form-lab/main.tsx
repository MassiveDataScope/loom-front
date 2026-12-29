import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { FormsDemo } from "../../../playground/FormsDemo";
import "../../../src/ui/tokens.css";

const root = document.getElementById("root");
if (!root) throw new Error("The lab needs a #root element");
createRoot(root).render(
  <StrictMode>
    <main>
      <h1>Form lab</h1>
      <FormsDemo />
    </main>
  </StrictMode>,
);
