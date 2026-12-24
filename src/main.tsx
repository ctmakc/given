import "@fontsource-variable/rethink-sans";
import "@fontsource-variable/atkinson-hyperlegible-next";
import * as Sentry from "@sentry/react";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { scrub } from "./scrub";
import "./styles.css";

// Errors only. A board link is the key to that board, so it is removed before anything leaves the phone.
Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  beforeSend: (event) => scrub(event),
  beforeBreadcrumb: (crumb) => (crumb.category === "navigation" ? null : scrub(crumb)),
});

const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL);

createRoot(document.getElementById("root")!, {
  onUncaughtError: Sentry.reactErrorHandler(),
  onCaughtError: Sentry.reactErrorHandler(),
}).render(
  <ConvexProvider client={convex}>
    <Sentry.ErrorBoundary fallback={<p className="oops">Something broke. Reload the page and check the log before giving anything.</p>}>
      <App />
    </Sentry.ErrorBoundary>
  </ConvexProvider>,
);
