import React from "react";
import { createRoot } from "react-dom/client";
import SidekickWidget from "./SidekickWidget.jsx";

const mount = document.getElementById("flowbot-sidekick-root");

if (mount && !mount.dataset.mounted) {
  mount.dataset.mounted = "true";
  createRoot(mount).render(
    <React.StrictMode>
      <SidekickWidget />
    </React.StrictMode>
  );
}
