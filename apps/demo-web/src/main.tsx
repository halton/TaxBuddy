import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";

const params = new URLSearchParams(window.location.search);
if (params.get("variant") === "unknown-layout") {
  const meta = document.querySelector('meta[name="taxbuddy-fingerprint"]');
  meta?.setAttribute("content", "fp-unknown-drifted-layout");
}

const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App isUnknownVariant={params.get("variant") === "unknown-layout"} />
    </React.StrictMode>
  );
}
