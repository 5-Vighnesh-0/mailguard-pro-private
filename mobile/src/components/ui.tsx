import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { EASE_OUT } from "../lib/motion";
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

/** Diameter of a circle centred at (x, y) that covers every corner of a w x h box. */
export function coverDiameter(w: number, h: number, x: number, y: number) {
  return Math.ceil(2 * Math.max(Math.hypot(x, y), Math.hypot(w - x, y), Math.hypot(x, h - y), Math.hypot(w - x, h - y)));
}

/**
 * The "origin" press: a circle grows from exactly where the finger lands until it covers the
 * button, and shrinks back when it lifts (0.5 s, ease-out-expo, as the 21st.dev OriginButton),
 * with a slight 0.985 squeeze. Scale and opacity only, so it runs on the native driver.
 */
function useOriginFill(ref: RefObject<View | null>) {
  const [fill] = useState(() => new Animated.Value(0));
  const [press] = useState(() => new Animated.Value(0));
  const [dot, setDot] = useState({ x: 0, y: 0, d: 0 });
  const run = (v: Animated.Value, to: number) => Animated.timing(v, { toValue: to, duration: 500, easing: EASE_OUT, useNativeDriver: !isWeb }).start();
  const onPressIn = (e: GestureResponderEvent) => {
    const { pageX, pageY } = e.nativeEvent;
    // locationX is relative to whichever child was touched (the label, the icon), so measure the button itself
    ref.current?.measureInWindow((bx, by, w, h) => {
      const x = Math.min(Math.max(pageX - bx, 0), w);
      const y = Math.min(Math.max(pageY - by, 0), h);
      setDot({ x, y, d: coverDiameter(w, h, x, y) });
      fill.setValue(0);
      run(fill, 1);
    });
    Animated.timing(press, { toValue: 1, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: !isWeb }).start();
  };
  const onPressOut = () => {
    run(fill, 0);
    Animated.spring(press, { toValue: 0, speed: 18, bounciness: 6, useNativeDriver: !isWeb }).start();
  };
  const circle = (tint: string) => (
    <Animated.View
      pointerEvents="none"
      style={{ position: "absolute", left: dot.x - dot.d / 2, top: dot.y - dot.d / 2, width: dot.d, height: dot.d, borderRadius: dot.d / 2, backgroundColor: tint, transform: [{ scale: fill }] }}
    />
  );
  const squeeze = { transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.985] }) }] };
  return { fill, press, onPressIn, onPressOut, circle, squeeze };
}

/**
 * The one main button per screen: solid lime with dark ink, the website's lime glow and dark key
 * edge, and the origin press (a deeper lime grows from the finger). `busy` shows a spinner and
 * blocks presses; `done` briefly swaps the label for a check (e.g. "Saved"). `icon` replaces the arrow.
 */
export function PrimaryButton({ label, onPress, busy, done, icon, style }: { label: string; onPress: () => void; busy?: boolean; done?: string | false; icon?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const ref = useRef<View>(null);
  const o = useOriginFill(ref);
  const text = done || label;
  return (
    <Pressable
      onPress={() => {
        if (!isWeb) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      onPressIn={o.onPressIn}
      onPressOut={o.onPressOut}
      disabled={busy}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={text}
      accessibilityState={{ busy }}
    >
      {/* the glow lives on an outer layer: the inner one clips the growing circle */}
      <Animated.View style={[s.primaryGlow, busy && { opacity: 0.55 }, o.squeeze]}>
        <View ref={ref} style={s.primary}>
          {o.circle(PRIMARY_FILL)}
          {busy ? (
            <ActivityIndicator color={color.accentInk} />
          ) : (
            <>
              <Text style={s.primaryText} numberOfLines={1}>
                {text}
              </Text>
              <Animated.View style={{ transform: [{ translateX: o.press.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }) }] }}>
                {done ? <Icon ios="checkmark" material="check" size={17} color={color.accentInk} /> : (icon ?? <Icon ios="arrow.right" material="arrow_forward" size={17} color={color.accentInk} />)}
              </Animated.View>
            </>
          )}
        </View>
      </Animated.View>
    </Pressable>
  );
}

/** A deeper lime for the main button's press fill: same hue, darker, so the dark label stays readable. */
const PRIMARY_FILL = "#A8D61E";

/**
 * The second action on a screen: the website's raised dark plate with its drop shadow; pressed,
 * lime floods in from the finger and the label turns dark ink as it's covered.
 */
export function SecondaryButton({ label, onPress, icon, style, accessibilityLabel }: { label: string; onPress: () => void; icon?: ReactNode; style?: StyleProp<ViewStyle>; accessibilityLabel?: string }) {
  const ref = useRef<View>(null);
  const o = useOriginFill(ref);
  return (
    <Pressable
      onPress={() => {
        if (!isWeb) Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      onPressIn={o.onPressIn}
      onPressOut={o.onPressOut}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <Animated.View ref={ref} style={[s.secondary, o.squeeze]}>
        {o.circle(color.accent)}
        {icon}
        <View>
          <Animated.Text style={[s.secondaryText, { opacity: o.fill.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: "clamp" }) }]}>{label}</Animated.Text>
          <Animated.Text
            style={[s.secondaryText, s.inkOverlay, { opacity: o.fill.interpolate({ inputRange: [0.3, 0.8], outputRange: [0, 1], extrapolate: "clamp" }) }]}
            importantForAccessibility="no"
            accessibilityElementsHidden
          >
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
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.13)",
    ...gradient("linear-gradient(180deg, rgba(255,255,255,0.1), rgba(255,255,255,0.03))"),
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.1), 0 8px 18px -12px rgba(0,0,0,0.9)",
  },
  inkOverlay: { position: "absolute", left: 0, top: 0, color: color.accentInk },
  secondaryText: { ...font.bodySemi, fontSize: 15, color: color.ink },
  card: { padding: 16, borderRadius: radius.card, backgroundColor: color.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: color.lineStrong },
});
