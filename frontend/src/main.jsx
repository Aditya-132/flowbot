import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import SidekickWidget from "./SidekickWidget.jsx";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <>
      <App />
      <SidekickWidget />
    </>
  </React.StrictMode>
);
