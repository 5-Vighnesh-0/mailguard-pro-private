import { Platform, type TextStyle, type ViewStyle } from "react-native";

// Navy & teal (owner's brief, 13 Oct 2026): deep navy ground, near-white ink, one teal
// accent; pass / warn / fail tuned to stay distinct on navy. Every text colour here
// is at least 5:1 on `surfaceHigh`, the lightest ground (checked with the WCAG formula).
export const color = {
  void: "#0B1628",
  /** inputs and inset code blocks: one step deeper than the ground */
  deep: "#081221",
  surface: "#11213A",
  surfaceHigh: "#182C49",
  line: "rgba(148,180,220,0.12)",
  lineStrong: "rgba(148,180,220,0.22)",
  ink: "#F2F6FB",
  inkMuted: "#C2CFDF",
  inkDim: "#93A6BF",
  accent: "#2DD4BF",
  accentSoft: "#5EEAD4",
  /** text and icons on a teal fill (7.8:1) */
  accentInk: "#042F2A",
  sky: "#7DD3FC",
  pass: "#4ADE80",
  warn: "#FBBF24",
  fail: "#F87171",
};

/** rgba() from a #rrggbb token, for tinted fills and borders. */
export const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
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
  hero: { ...font.display, fontSize: 38, lineHeight: 43, letterSpacing: -0.9, color: color.ink },
  title: { ...font.display, fontSize: 30, lineHeight: 35, letterSpacing: -0.6, color: color.ink },
  heading: { ...font.bodySemi, fontSize: 19, lineHeight: 24, letterSpacing: -0.3, color: color.ink },
  body: { ...font.body, fontSize: 16, lineHeight: 23, color: color.inkMuted },
  small: { ...font.body, fontSize: 14, lineHeight: 20, color: color.inkMuted },
  caption: { ...font.body, fontSize: 12.5, lineHeight: 17, color: color.inkDim },
  /** small upper-case label above a group (used sparingly) */
  label: { ...font.bodySemi, fontSize: 11.5, lineHeight: 14, letterSpacing: 1.2, textTransform: "uppercase", color: color.inkDim },
  data: { ...font.mono, fontSize: 13, color: color.ink, fontVariant: ["tabular-nums"] },
} satisfies Record<string, TextStyle>;

export const radius = { card: 18, control: 12, pill: 999 };

export const gradeColor = (grade: string) =>
  ({ A: color.pass, B: color.accent, C: color.warn, D: "#FB923C", F: color.fail })[grade] ?? color.inkDim;

export const severityColor = (s: string) =>
  ({ critical: color.fail, high: color.fail, medium: color.warn, low: color.sky })[s] ?? color.inkDim;

export const toneColor = (tone: "pass" | "info" | "warn" | "fail" | "neutral") =>
  ({ pass: color.pass, info: color.accent, warn: color.warn, fail: color.fail, neutral: color.inkDim })[tone];

export const isWeb = Platform.OS === "web";

/**
 * CSS gradient background. Native renders it via experimental_backgroundImage;
 * react-native-web ignores that prop but passes the standard backgroundImage through.
 */
export const gradient = (css: string): ViewStyle =>
  Platform.OS === "web" ? ({ backgroundImage: css } as ViewStyle) : { experimental_backgroundImage: css };
