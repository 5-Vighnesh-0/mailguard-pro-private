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

/**
 * One press value (0 up, 1 down) on the native driver, timed like the website's .btn: a quick
 * give on press (90 ms), released on a spring that settles just past rest.
 */
function usePress() {
  const [p] = useState(() => new Animated.Value(0));
  const down = () => Animated.timing(p, { toValue: 1, duration: 90, easing: Easing.out(Easing.quad), useNativeDriver: !isWeb }).start();
  const up = () => Animated.spring(p, { toValue: 0, speed: 18, bounciness: 9, useNativeDriver: !isWeb }).start();
  return [p, down, up] as const;
}

/**
 * The one main button per screen, as on the website (.btn-primary): solid lime with dark ink,
 * a lime glow underneath and a darker key edge along the bottom; pressed, it gives a little,
 * sinks (inner shadow) and a light sweeps across it. `busy` shows a spinner and blocks presses;
 * `done` briefly swaps the label for a check (e.g. "Saved"). `icon` replaces the arrow.
 */
export function PrimaryButton({ label, onPress, busy, done, icon, style }: { label: string; onPress: () => void; busy?: boolean; done?: string | false; icon?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [p, down, up] = usePress();
  const [shine] = useState(() => new Animated.Value(0));
  const [w, setW] = useState(0);
  const text = done || label;
  const press = () => {
    down();
    shine.setValue(0);
    Animated.timing(shine, { toValue: 1, duration: 700, easing: Easing.out(Easing.exp), useNativeDriver: !isWeb }).start();
  };
  return (
    <Pressable
      onPress={() => {
        if (!isWeb) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      onPressIn={press}
      onPressOut={up}
      disabled={busy}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ busy }}
    >
      {/* the glow lives on an outer layer: an inner one clips for the sweep */}
      <Animated.View style={[s.primaryGlow, busy && { opacity: 0.55 }, { transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) }] }]}>
        <View style={s.primary} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          {w > 0 && (
            <Animated.View
              pointerEvents="none"
              style={[s.sweep, { width: w * 0.6, transform: [{ translateX: shine.interpolate({ inputRange: [0, 1], outputRange: [-w * 0.8, w * 1.3] }) }] }]}
            />
          )}
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.primarySunk, { opacity: p }]} />
          {busy ? (
            <ActivityIndicator color={color.accentInk} />
          ) : (
            <>
              <Text style={s.primaryText} numberOfLines={1}>
                {text}
              </Text>
              <Animated.View style={{ transform: [{ translateX: p.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }) }] }}>
                {done ? <Icon ios="checkmark" material="check" size={17} color={color.accentInk} /> : (icon ?? <Icon ios="arrow.right" material="arrow_forward" size={17} color={color.accentInk} />)}
              </Animated.View>
            </>
          )}
        </View>
      </Animated.View>
    </Pressable>
  );
}

/** The second action on a screen, as on the website (.btn-secondary): a raised plate lit along its top edge; pressed, it sinks. */
export function SecondaryButton({ label, onPress, icon, style, accessibilityLabel }: { label: string; onPress: () => void; icon?: ReactNode; style?: StyleProp<ViewStyle>; accessibilityLabel?: string }) {
  const [p, down, up] = usePress();
  return (
    <Pressable
      onPress={() => {
        if (!isWeb) Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      onPressIn={down}
      onPressOut={up}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <Animated.View style={[s.secondary, { transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) }] }]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.secondarySunk, { opacity: p }]} />
        {icon}
        <Text style={s.secondaryText}>{label}</Text>
      </Animated.View>
    </Pressable>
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
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(232,240,210,0.12)" strokeWidth={stroke} fill="none" />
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
  // Website .btn-primary: glow 0 10px 28px -12px signal/0.6 and a dark key edge inside the bottom
  primaryGlow: { borderRadius: radius.control, boxShadow: `0 10px 28px -12px ${alpha(color.accent, 0.6)}` },
  primary: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 22,
    borderRadius: radius.control,
    overflow: "hidden",
    backgroundColor: color.accent,
    boxShadow: "inset 0 -2px 0 rgba(0,0,0,0.16)",
  },
  primarySunk: { borderRadius: radius.control, boxShadow: "inset 0 2px 5px rgba(0,0,0,0.28)" },
  sweep: { position: "absolute", top: 0, bottom: 0, left: 0, ...gradient("linear-gradient(105deg, rgba(255,255,255,0) 20%, rgba(255,255,255,0.7) 50%, rgba(255,255,255,0) 80%)") },
  primaryText: { ...font.display, fontSize: 16.5, letterSpacing: -0.2, color: color.accentInk },
  // Website .btn-secondary: a raised plate, lit along its top edge, with a soft drop shadow
  secondary: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 22,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.13)",
    ...gradient("linear-gradient(180deg, rgba(255,255,255,0.1), rgba(255,255,255,0.03))"),
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.1), 0 8px 18px -12px rgba(0,0,0,0.9)",
  },
  secondarySunk: { borderRadius: radius.control, backgroundColor: "rgba(0,0,0,0.25)", boxShadow: "inset 0 2px 6px rgba(0,0,0,0.5)" },
  secondaryText: { ...font.bodySemi, fontSize: 15, color: color.ink },
  card: { padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
});
