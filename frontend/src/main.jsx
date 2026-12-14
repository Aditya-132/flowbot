import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import SidekickWidget from "./SidekickWidget.jsx";
import AdminApp from "./Admin.jsx";
import BillingPage from "./Billing.jsx";
import EmailTrackingApp from "./EmailTracking.jsx";

const path = window.location.pathname;
const isAdminRoute = path === "/admin" || path.startsWith("/admin/");
const isBillingRoute = path === "/billing" || path.startsWith("/billing/");
const isEmailTrackingRoute = path.toLowerCase() === "/emailtracking" || path.toLowerCase() === "/emailtracking/";
const isGlobalLeadLandingRoute = path.toLowerCase() === "/global-lead-finder" || path.toLowerCase() === "/global-lead-finder/";
if (isGlobalLeadLandingRoute) document.documentElement.classList.add("flowbot-global-lead-landing");
const GlobalLeadLanding = isGlobalLeadLandingRoute ? (await import("./GlobalLeadLanding.jsx")).default : null;

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {isGlobalLeadLandingRoute ? <GlobalLeadLanding /> : isAdminRoute ? <AdminApp /> : isBillingRoute ? <BillingPage /> : isEmailTrackingRoute ? <EmailTrackingApp /> : <><App /><SidekickWidget /></>}
  </React.StrictMode>
);
