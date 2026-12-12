import { promptOptions } from "@openuidev/dashboard-library";
import { OpenUIClient } from "@openuidev/server";
import spec from "../generated/spec.json";
import { dataTools } from "./data";

// OpenUI Cloud, or your own deployment of it, such as a local stack at http://localhost:3102.
export const baseUrl = (process.env.THESYS_BASE_URL || "https://api.thesys.dev").replace(
  /\/+$/,
  "",
);

// Reads THESYS_API_KEY when it makes a request.
export const openui = new OpenUIClient({ baseUrl });

// There is no sign-in, so every browser shares one local user, as in apps from `openui create`.
// Use the signed-in user's id instead when you add authentication: users read and edit only
// their own dashboards.
export const userId = () => process.env.DEMO_USER_ID || "assistant-ui-dashboards-demo";

// One definition for every dashboard: the components it's built from, the model that builds
// it, and where its data comes from: our make.fun data tools. Its interpreter runs those tools
// for the browser.
export const dashboards = openui.defineDashboard({
  // The specification `npm run generate` writes from src/library.ts, so the server never loads
  // the React components the browser renders with.
  library: spec,
  model: process.env.OPENUI_DASHBOARD_MODEL || "google/gemini-4-neon-free",
  tools: dataTools,
  // The kit's examples and rules, with our own preamble.
  promptOptions: {
    preamble:
      "You build dashboards about make.fun bounties: open competitions and their deadlines and prize pools, makers' entries and placements, and tracked competitors europa-nova and quick-lark-12. All data is live from the make.fun public API, loaded by Query() each time the dashboard opens. Blind-round bounties hide ranks and scores until the final publishes: say so instead of inventing a rank. An entry can be replaced near the deadline, so always show the latest entry of record.",
    examples: promptOptions.examples,
    additionalRules: promptOptions.additionalRules,
  },
});
