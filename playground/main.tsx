import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

const root = document.getElementById("root");
if (!root) throw new Error("The playground needs a #root element");

createRoot(root).render(
  <StrictMode>
    <main>
      <h1>loom-front playground</h1>
    </main>
  </StrictMode>,
);
