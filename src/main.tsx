import React from "react";
import ReactDOM from "react-dom/client";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErrorBoundary } from "./components/ErrorBoundary";
import App from "./App";
import "./index.css";

// Polyfill crypto.randomUUID for older WebViews
if (typeof window !== 'undefined') {
  if (!window.crypto) {
    // @ts-ignore
    window.crypto = {} as any;
  }
  if (!window.crypto.randomUUID) {
    // @ts-ignore
    window.crypto.randomUUID = function () {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    };
  }
}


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
