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
          toastOptions={{
            className: "glass border-border/40 text-foreground shadow-2xl rounded-[1.2rem] p-3.5 select-none",
            descriptionClassName: "text-muted-foreground text-[11px] mt-0.5",
          }}
        />
      </TooltipProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
