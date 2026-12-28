import React from "react";
import { Toaster } from "sonner";
import ReactDOM from "react-dom/client";
import "../src/styles.css";
import { Route as IndexRoute } from "../src/routes/index";
import { LanguageProvider } from '../src/components/LanguageProvider';
import { useViewportSafety } from '../src/hooks/useViewportSafety';

// Render the Index component directly (no router needed for single-page Electron build)
const Index = (IndexRoute.options as { component: React.ComponentType }).component;
function DesktopStudio() {
  useViewportSafety();
  return <LanguageProvider><Index /><Toaster theme="dark" /></LanguageProvider>;
}

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");
ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <DesktopStudio />
  </React.StrictMode>,
);
