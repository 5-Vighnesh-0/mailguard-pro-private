import { Platform, type TextStyle, type ViewStyle } from "react-native";

// Flagship palette (PRODUCT.md, 28 Sep 2026): true black, graphite surfaces,
// one electric blue accent, system green/red for state.
export const color = {
  void: "#000000",
  surface: "#0f1115",
  surfaceHigh: "#16191f",
  line: "rgba(255,255,255,0.08)",
  lineStrong: "rgba(255,255,255,0.12)",
  ink: "#ffffff",
  inkMuted: "#c7c7cc",
  inkDim: "#8e8e93",
  accent: "#2f6bff",
  accentSoft: "#7aa2ff",
  sky: "#64d2ff",
  pass: "#34c759",
  warn: "#ffd60a",
  fail: "#ff453a",
};

const system = Platform.select({ ios: "System", android: "sans-serif", default: "system-ui, -apple-system, Roboto, sans-serif" });

// System face carries the UI (SF Pro / Roboto, per the platform guidance);
// JetBrains Mono only for addresses, DNS records and other data.
export const font = {
  display: { fontFamily: system, fontWeight: "700" },
  displayMedium: { fontFamily: system, fontWeight: "600" },
  body: { fontFamily: system, fontWeight: "400" },
  bodyMedium: { fontFamily: system, fontWeight: "500" },
  bodySemi: { fontFamily: system, fontWeight: "600" },
  mono: { fontFamily: "JetBrainsMono_400Regular" },
  monoBold: { fontFamily: "JetBrainsMono_600SemiBold" },
} satisfies Record<string, TextStyle>;

export const type = {
  hero: { ...font.display, fontSize: 40, lineHeight: 44, letterSpacing: -1, color: "#fff" },
  title: { ...font.display, fontSize: 30, lineHeight: 35, letterSpacing: -0.6, color: "#fff" },
  heading: { ...font.bodySemi, fontSize: 20, lineHeight: 25, letterSpacing: -0.3, color: "#fff" },
  body: { ...font.body, fontSize: 16, lineHeight: 22, color: color.inkMuted },
  small: { ...font.body, fontSize: 14, lineHeight: 19, color: color.inkMuted },
  caption: { ...font.body, fontSize: 12.5, lineHeight: 16, color: color.inkDim },
  data: { ...font.mono, fontSize: 13, color: color.ink, fontVariant: ["tabular-nums"] },
} satisfies Record<string, TextStyle>;

export const radius = { card: 18, control: 12, pill: 999 };

export const gradeColor = (grade: string) =>
  ({ A: color.pass, B: color.accentSoft, C: color.warn, D: "#ff9f0a", F: color.fail })[grade] ?? color.inkDim;

export const severityColor = (s: string) =>
  ({ critical: color.fail, high: color.fail, medium: color.warn, low: color.sky })[s] ?? color.inkDim;

export const toneColor = (tone: "pass" | "info" | "warn" | "fail" | "neutral") =>
  ({ pass: color.pass, info: color.accentSoft, warn: color.warn, fail: color.fail, neutral: color.inkDim })[tone];

export const isWeb = Platform.OS === "web";

/**
 * CSS gradient background. Native renders it via experimental_backgroundImage;
 * react-native-web ignores that prop but passes the standard backgroundImage through.
 */
export const gradient = (css: string): ViewStyle =>
  Platform.OS === "web" ? ({ backgroundImage: css } as ViewStyle) : { experimental_backgroundImage: css };
