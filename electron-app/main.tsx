import React from "react";
import { Toaster } from "sonner";
import ReactDOM from "react-dom/client";
import "../src/styles.css";
import { Route as IndexRoute } from "../src/routes/index";
import { LanguageProvider } from '../src/components/LanguageProvider';

// Render the Index component directly (no router needed for single-page Electron build)
const Index = (IndexRoute.options as { component: React.ComponentType }).component;

const root = document.getElementById("root");
if (!root) throw new Error("Missing root");
ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <LanguageProvider><Index /><Toaster theme="dark" /></LanguageProvider>
  </React.StrictMode>,
);
