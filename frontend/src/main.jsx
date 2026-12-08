import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import SidekickWidget from "./SidekickWidget.jsx";\nimport AdminApp from "./Admin.jsx";

const isAdminRoute = window.location.pathname === "/admin" || window.location.pathname.startsWith("/admin/");

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {isAdminRoute ? <AdminApp /> : <><App /><SidekickWidget /></>}
  </React.StrictMode>
);
