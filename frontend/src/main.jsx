import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import Forum from "./Forum.jsx";

// /forum and /forum/:id render the community forum; everything else is the builder.
const isForum = /^\/forum(\/|$)/.test(window.location.pathname);

createRoot(document.getElementById("root")).render(
  <React.StrictMode>{isForum ? <Forum /> : <App />}</React.StrictMode>
);
