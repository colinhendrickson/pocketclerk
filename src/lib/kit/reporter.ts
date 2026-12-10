"use client";

import { createReporter, setKnownRoutes } from "./report";
import { ROUTE_TEMPLATES } from "./routes";
import { settingsStore } from "./store";

setKnownRoutes(ROUTE_TEMPLATES);

/** The app's one reporter: off when the person switched reports off in Settings. */
export const reporter = createReporter({
  app: "pocketclerk",
  endpoint: "/api/report",
  enabled: () => settingsStore.get().reports,
});
