import "@fontsource-variable/inter";
// Display face: one file per subset covering weight 100-900 and width 62-125% (font-display: swap)
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/jetbrains-mono";
import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { listenForErrors } from "./lib/reportError";
import { startStringTune } from "./lib/stringTune";

listenForErrors();

startStringTune();

// Hoverable cards' spotlight (index.css .glass-hover) follows a mouse pointer
document.addEventListener(
  "pointermove",
  (e) => {
    if (e.pointerType !== "mouse") return;
    const el = (e.target as Element | null)?.closest?.<HTMLElement>(".glass-hover");
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--spot-x", `${e.clientX - r.left}px`);
    el.style.setProperty("--spot-y", `${e.clientY - r.top}px`);
  },
  { passive: true },
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
