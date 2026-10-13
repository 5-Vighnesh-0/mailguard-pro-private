import * as Haptics from "expo-haptics";
import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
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

/** Lime fill, lit slightly from the top; kept as a gradient string so callers stay unchanged. */
export const PRIMARY_GRADIENT = "linear-gradient(180deg, #e3ff80 0%, #d4ff3f 100%)";

/**
 * One press value (0 up, 1 down) on the native driver: in fast, out slow, so the solid fill
 * is still visible for a beat after the finger lifts.
 */
function usePress() {
  const [p] = useState(() => new Animated.Value(0));
  const down = () => Animated.timing(p, { toValue: 1, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: !isWeb }).start();
  const up = () => Animated.timing(p, { toValue: 0, duration: 420, delay: 140, easing: Easing.inOut(Easing.quad), useNativeDriver: !isWeb }).start();
  return [p, down, up] as const;
}

/** Frosted glass behind a button: a real blur on native, a translucent fill on web. */
function Glass() {
  return (
    <>
      {!isWeb && <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFill} />}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.glassTint]} />
      <View pointerEvents="none" style={s.glassLip} />
    </>
  );
}

/**
 * The one main button per screen, in glass: at rest it's frosted and see-through with a lime
 * rim, lime label and a lime disk; pressed, solid lime floods in, the label turns dark, the
 * disk inverts and its arrow turns up-right. `busy` shows a spinner and blocks presses;
 * `done` briefly swaps the label for a check (e.g. "Saved"). `icon` replaces the arrow.
 */
export function PrimaryButton({ label, onPress, busy, done, icon, style }: { label: string; onPress: () => void; busy?: boolean; done?: string | false; icon?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [p, down, up] = usePress();
  const solid = { opacity: p };
  const clear = { opacity: p.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) };
  const text = done || label;
  const glyph = (tint: string) =>
    done ? <Icon ios="checkmark" material="check" size={16} color={tint} /> : icon ? icon : <Icon ios="arrow.right" material="arrow_forward" size={16} color={tint} />;
  return (
    <Pressable
      onPress={() => {
        if (!isWeb) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      onPressIn={down}
      onPressOut={up}
      disabled={busy}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ busy }}
    >
      <Animated.View style={[s.primary, busy && { opacity: 0.85 }, { transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 0.97] }) }] }]}>
        <Glass />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.solid, solid]} />
        {busy ? (
          <ActivityIndicator color={color.accent} style={{ flex: 1 }} />
        ) : (
          <>
            <View style={s.labelBox}>
              <Animated.Text style={[s.primaryText, clear]} numberOfLines={1}>
                {text}
              </Animated.Text>
              <Animated.Text style={[s.primaryText, s.overlay, { color: color.accentInk }, solid]} numberOfLines={1} importantForAccessibility="no" accessibilityElementsHidden>
                {text}
              </Animated.Text>
            </View>
            <Animated.View style={[s.disk, { transform: [{ translateX: p.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }) }, { rotate: done || icon ? "0deg" : p.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-45deg"] }) }] }]}>
              <Animated.View style={[StyleSheet.absoluteFill, s.diskFill, { backgroundColor: color.accent }, clear]} />
              <Animated.View style={[StyleSheet.absoluteFill, s.diskFill, { backgroundColor: color.accentInk }, solid]} />
              <Animated.View style={[s.glyph, clear]}>{glyph(color.accentInk)}</Animated.View>
              <Animated.View style={[s.glyph, solid]}>{glyph(color.accent)}</Animated.View>
            </Animated.View>
          </>
        )}
      </Animated.View>
    </Pressable>
  );
}

/** The second action on a screen: the same glass, lighter; solid lime while pressed. */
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
      <Animated.View style={[s.secondary, { transform: [{ scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, 0.97] }) }] }]}>
        <Glass />
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.solid, { opacity: p }]} />
        {icon}
        <View>
          <Animated.Text style={[s.secondaryText, { opacity: p.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>{label}</Animated.Text>
          <Animated.Text style={[s.secondaryText, s.overlay, { color: color.accentInk, opacity: p }]} importantForAccessibility="no" accessibilityElementsHidden>
            {label}
          </Animated.Text>
        </View>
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
  primary: { height: 58, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 24, paddingRight: 7, borderRadius: radius.pill, overflow: "hidden", borderWidth: 1.5, borderColor: alpha(color.accent, 0.7) },
  secondary: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 22, borderRadius: radius.pill, overflow: "hidden", borderWidth: 1, borderColor: alpha(color.accent, 0.5) },
  /** the glass: a faint lime-white veil over the blur, lit along the top edge */
  glassTint: { ...gradient(`linear-gradient(180deg, ${alpha(color.accent, 0.16)} 0%, rgba(255,255,255,0.04) 55%, ${alpha(color.accent, 0.08)} 100%)`), backgroundColor: "rgba(255,255,255,0.05)" },
  glassLip: { position: "absolute", left: 20, right: 20, top: 0, height: 1, backgroundColor: "rgba(255,255,255,0.35)" },
  solid: { backgroundColor: color.accent },
  labelBox: { flex: 1, marginRight: -34 },
  overlay: { position: "absolute", left: 0, right: 0, top: 0 },
  primaryText: { ...font.display, fontSize: 16.5, letterSpacing: -0.2, color: color.accent, textAlign: "center" },
  disk: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
  diskFill: { borderRadius: 21 },
  glyph: { position: "absolute" },
  secondaryText: { ...font.display, fontSize: 15, letterSpacing: -0.1, color: color.accent },
  card: { padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
});
