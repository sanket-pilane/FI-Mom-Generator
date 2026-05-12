import React from "react";
import ReactDOM from "react-dom/client";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErrorBoundary } from "./components/ErrorBoundary";
import App from "./App";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <TooltipProvider>
        <App />
        <Toaster
          position="top-right"
          theme="system"
          richColors
          closeButton
          duration={4000}
        />
      </TooltipProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
