import * as Haptics from "expo-haptics";
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import type { HelpKey } from "../lib/help";
import { alpha, color, font, gradient, isWeb, radius, type } from "../lib/theme";
import { HelpTip } from "./HelpTip";
import { Icon } from "./Icon";

/** Pressable with a spring press-in and a light haptic tick. */
const PLACEMENT = ["position", "top", "right", "bottom", "left", "zIndex", "margin", "marginTop", "marginRight", "marginBottom", "marginLeft", "marginHorizontal", "marginVertical", "flex", "flexGrow", "flexShrink", "flexBasis", "alignSelf"] as const;

export function Tap({ style, children, haptic = true, onPress, ...rest }: Omit<PressableProps, "style" | "children"> & { style?: StyleProp<ViewStyle>; children: ReactNode; haptic?: boolean }) {
  const [scale] = useState(() => new Animated.Value(1));
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: !isWeb, speed: 40, bounciness: 4 }).start();
  // Placement belongs on the touchable so its hit area is where the view is drawn (an absolute
  // close button, a flex: 1 segment); the look stays on the inner view that scales on press
  const outer: ViewStyle = {};
  const inner: Record<string, unknown> = { ...StyleSheet.flatten(style) };
  for (const k of PLACEMENT) {
    if (k in inner) {
      (outer as Record<string, unknown>)[k] = inner[k];
      delete inner[k];
    }
  }
  return (
    <Pressable
      {...rest}
      style={outer}
      onPressIn={() => to(0.97)}
      onPressOut={() => to(1)}
      onPress={(e) => {
        if (haptic && !isWeb) Haptics.selectionAsync().catch(() => {});
        onPress?.(e);
      }}
    >
      <Animated.View style={[inner as ViewStyle, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Teal fill, lit slightly from the top; kept as a gradient string so callers stay unchanged. */
export const PRIMARY_GRADIENT = "linear-gradient(180deg, #5eead4 0%, #2dd4bf 100%)";

/**
 * The one filled button per screen: teal with navy ink. `busy` shows a spinner and blocks
 * presses; `done` briefly swaps the label for a check (e.g. "Saved").
 */
export function PrimaryButton({ label, onPress, busy, done, icon, style }: { label: string; onPress: () => void; busy?: boolean; done?: string | false; icon?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Tap onPress={onPress} disabled={busy} style={[s.primary, busy && { opacity: 0.8 }, style]} accessibilityRole="button" accessibilityLabel={done || label} accessibilityState={{ busy }}>
      {busy ? (
        <ActivityIndicator color={color.accentInk} />
      ) : done ? (
        <>
          <Icon ios="checkmark" material="check" size={17} color={color.accentInk} />
          <Text style={s.primaryText}>{done}</Text>
        </>
      ) : (
        <Text style={s.primaryText}>{label}</Text>
      )}
      {!busy && !done && icon}
    </Tap>
  );
}

/** Outlined teal button for the second action on a screen. */
export function SecondaryButton({ label, onPress, icon, style, accessibilityLabel }: { label: string; onPress: () => void; icon?: ReactNode; style?: StyleProp<ViewStyle>; accessibilityLabel?: string }) {
  return (
    <Tap onPress={onPress} style={[s.secondary, style]} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}>
      {icon}
      <Text style={s.secondaryText}>{label}</Text>
    </Tap>
  );
}

/** Section heading with an optional (i) tip and an aside (count, total) on the right. */
export function Heading({ children, aside, asideColor, help }: { children: ReactNode; aside?: ReactNode; asideColor?: string; help?: HelpKey }) {
  return (
    <View style={s.headingRow}>
      <View style={s.headingLeft}>
        <View style={s.headingBar} />
        <Text style={[type.heading, { flexShrink: 1 }]} accessibilityRole="header">
          {children}
        </Text>
        {help && <HelpTip topic={help} />}
      </View>
      {aside != null && <Text style={[s.aside, asideColor ? { color: asideColor } : null]}>{aside}</Text>}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** The website's score ring: blue sweep that draws in once. */
export function ScoreRing({ score, size = 168, stroke = 10, children }: { score: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(progress, { toValue: score / 100, duration: 1100, easing: Easing.out(Easing.exp), useNativeDriver: false }).start();
  }, [score, progress]);
  const offset = progress.interpolate({ inputRange: [0, 1], outputRange: [c, 0] });

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={color.accent} />
            <Stop offset="0.6" stopColor={color.accentSoft} />
            <Stop offset="1" stopColor={color.accentSoft} />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(148,180,220,0.12)" strokeWidth={stroke} fill="none" />
        {isWeb ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke="url(#ring)"
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={c * (1 - score / 100)}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : (
        <AnimatedCircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="url(#ring)"
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
        )}
      </Svg>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  headingRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 34, marginBottom: 14 },
  headingLeft: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  headingBar: { width: 3, height: 16, borderRadius: 2, backgroundColor: color.accent },
  aside: { ...font.bodyMedium, fontSize: 13, color: color.inkDim, fontVariant: ["tabular-nums"] },
  primary: {
    height: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 22,
    borderRadius: radius.pill,
    backgroundColor: color.accent,
    ...gradient(PRIMARY_GRADIENT),
    shadowColor: "#020814",
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  primaryText: { ...font.bodySemi, fontSize: 16, color: color.accentInk },
  secondary: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 20, borderRadius: radius.pill, borderWidth: 1, borderColor: alpha(color.accent, 0.45), backgroundColor: alpha(color.accent, 0.08) },
  secondaryText: { ...font.bodySemi, fontSize: 15, color: color.accentSoft },
  card: { padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
});
