import type { ThemeProviderProps } from "@openuidev/dashboard-library";

/**
 * Dashboard-library tokens for direction C (charred wheatpaste poster): the
 * library renders in light mode on cream poster paper — black ink, poster
 * red accent, teal/yellow series, square corners, hard offset shadows.
 * Token names verified against the installed package types
 * (node_modules/@openuidev/dashboard-library/dist/components/ThemeProvider).
 * The .radar-screen CSS in globals.css adds the pasted-sheet treatments
 * (torn edges, tape, rotations) the tokens cannot express.
 */
export const posterLightTheme: ThemeProviderProps["lightTheme"] = {
  page: "#f0e6d2",
  surface: "#fffaf0",
  surfaceSubtle: "rgba(23, 19, 15, 0.05)",
  border: "rgba(23, 19, 15, 0.4)",
  borderStrong: "#17130f",
  ink: "#17130f",
  inkSecondary: "rgba(23, 19, 15, 0.82)",
  inkMuted: "rgba(23, 19, 15, 0.66)",
  grid: "rgba(23, 19, 15, 0.14)",
  accent: "#d92b1f",
  accentInk: "#ffffff",
  series1: "#d92b1f",
  series2: "#177e7a",
  series3: "#d9a400",
  series4: "#17130f",
  series5: "#e64b12",
  series6: "#0f5f5c",
  series7: "#8a5a2b",
  series8: "#5b4a8a",
  mutedMark: "rgba(23, 19, 15, 0.35)",
  good: "#0f5f5c",
  goodMark: "#177e7a",
  bad: "#b31d12",
  badMark: "#d92b1f",
  warning: "#8a5a00",
  warningSoft: "rgba(255, 210, 63, 0.4)",
  warningMark: "#d9a400",
  info: "#0f5f5c",
  neutralSoft: "rgba(23, 19, 15, 0.06)",
  mapLand: "#e7dbc2",
  radius: "0px",
  radiusMd: "0px",
  radiusSm: "0px",
  spaceXs: "4px",
  spaceSm: "8px",
  spaceMd: "12px",
  spaceLg: "16px",
  spaceXl: "24px",
  space2xl: "32px",
  shadow: "7px 7px 0 rgba(0, 0, 0, 0.35)",
  shadowPop: "10px 10px 0 rgba(0, 0, 0, 0.4)",
};
