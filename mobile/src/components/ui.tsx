import * as Haptics from "expo-haptics";
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import { color, font, gradient, isWeb, radius, type } from "../lib/theme";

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

/** Solid electric blue, as in the approved comp; kept as a gradient string so callers stay unchanged. */
export const PRIMARY_GRADIENT = "linear-gradient(180deg, #3a74ff 0%, #2f6bff 100%)";

/** The website's .btn-primary: electric-blue fill with a soft lifted shadow. */
export function PrimaryButton({ label, onPress, busy, icon, style }: { label: string; onPress: () => void; busy?: boolean; icon?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Tap onPress={onPress} disabled={busy} style={[s.primary, busy && { opacity: 0.75 }, style]} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy }}>
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{label}</Text>}
      {!busy && icon}
    </Tap>
  );
}

/** Section heading with an optional aside (count, total) on the right. */
export function Heading({ children, aside, asideColor }: { children: ReactNode; aside?: ReactNode; asideColor?: string }) {
  return (
    <View style={s.headingRow}>
      <Text style={type.heading}>{children}</Text>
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
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} fill="none" />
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
  headingRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12, marginTop: 34, marginBottom: 14 },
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
    shadowColor: color.accent,
    shadowOpacity: 0.4,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  primaryText: { ...font.bodySemi, fontSize: 15.5, color: "#fff" },
  card: { padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
});
