import { Platform, type TextStyle, type ViewStyle } from "react-native";

// Black & lime (owner's brief, 13 Oct 2026): near-black ground, warm off-white ink, one
// electric-lime accent (the website's signal colour); pass / warn / fail stay distinct from it.
// Every text colour here is at least 5:1 on `surfaceHigh`, the lightest ground.
export const color = {
  void: "#050505",
  /** inputs and inset code blocks: one step deeper than the ground */
  deep: "#000000",
  surface: "#0F100D",
  surfaceHigh: "#181A14",
  line: "rgba(232,240,210,0.09)",
  lineStrong: "rgba(232,240,210,0.18)",
  ink: "#F4F6EE",
  inkMuted: "#C4C8B8",
  inkDim: "#8E9383",
  accent: "#D4FF3F",
  accentSoft: "#E3FF80",
  /** text and icons on a lime fill */
  accentInk: "#141A00",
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

// Archivo (the website's display face) for headlines; the system face carries the UI;
// JetBrains Mono only for addresses, DNS records and other data.
export const font = {
  display: { fontFamily: "Archivo_800ExtraBold" },
  /** the stage words: one per screen, very large */
  black: { fontFamily: "Archivo_900Black" },
  displayMedium: { fontFamily: system, fontWeight: "600" },
  body: { fontFamily: system, fontWeight: "400" },
  bodyMedium: { fontFamily: system, fontWeight: "500" },
  bodySemi: { fontFamily: system, fontWeight: "600" },
  mono: { fontFamily: "JetBrainsMono_400Regular" },
  monoBold: { fontFamily: "JetBrainsMono_600SemiBold" },
} satisfies Record<string, TextStyle>;

export const type = {
  hero: { ...font.display, fontSize: 42, lineHeight: 44, letterSpacing: -1.6, color: color.ink },
  title: { ...font.display, fontSize: 34, lineHeight: 37, letterSpacing: -1.1, color: color.ink },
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
