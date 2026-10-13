import { useEffect, useState, type ReactNode } from "react";
import { Animated, Image, StyleSheet, Text, View, useWindowDimensions, type ImageSourcePropType, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { DURATION, EASE_OUT, useReduceMotion } from "../lib/motion";
import { color, font, gradient, isWeb, type } from "../lib/theme";

/** The website's photographs (frontend/src/assets), with their aspect so a crop can be placed. */
export const PHOTO = {
  passportClosed: { src: require("../../assets/photos/passport-closed.webp"), aspect: 1376 / 768 },
  passportStamped: { src: require("../../assets/photos/passport-stamped.webp"), aspect: 1376 / 768 },
  networkFiber: { src: require("../../assets/photos/network-fiber.webp"), aspect: 1376 / 576 },
  gatesCorridor: { src: require("../../assets/photos/gates-corridor.webp"), aspect: 1376 / 445 },
  rolloutSteps: { src: require("../../assets/photos/rollout-steps.webp"), aspect: 1376 / 768 },
  message: { src: require("../../assets/photos/message.webp"), aspect: 16 / 9 },
  compare: { src: require("../../assets/photos/compare.webp"), aspect: 16 / 9 },
  learn: { src: require("../../assets/photos/learn.webp"), aspect: 16 / 9 },
  monitor: { src: require("../../assets/photos/monitor.webp"), aspect: 16 / 9 },
} satisfies Record<string, { src: ImageSourcePropType; aspect: number }>;
export type Photo = (typeof PHOTO)[keyof typeof PHOTO];

/** Scrim only where copy sits: the bottom of the frame, as on the website's phone layout. */
export const BOTTOM_SCRIM = "linear-gradient(0deg, rgba(11,22,40,1) 0%, rgba(11,22,40,0.86) 40%, rgba(11,22,40,0.25) 100%)";

/**
 * A full-bleed photo plane, cropped like object-fit: cover with `focus` (0 left .. 1 right)
 * choosing what stays in frame. Given the screen's scrollY it drifts at a third of the
 * scroll speed and zooms slowly; pulled down (overscroll) it stretches to fill the gap.
 * Transform and opacity only, so the native driver runs it on the UI thread.
 */
export function PhotoPlane({ photo, width, height, focus = 0.5, opacity = 0.75, scrollY, style }: { photo: Photo; width: number; height: number; focus?: number; opacity?: number; scrollY?: Animated.Value; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const w = Math.max(width, height * photo.aspect);
  const h = w / photo.aspect;
  const move =
    scrollY && !reduce
      ? [
          { translateY: scrollY.interpolate({ inputRange: [-200, 0, height], outputRange: [-100, 0, height / 3], extrapolate: "clamp" }) },
          { scale: scrollY.interpolate({ inputRange: [-200, 0, height], outputRange: [1.06 + 200 / height, 1.06, 1.16], extrapolate: "clamp" }) },
        ]
      : [{ scale: 1.06 }];
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, width, height, overflow: "hidden" }, style]}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity, transform: move }]}>
        <Image source={photo.src} accessible={false} style={{ position: "absolute", width: w, height: h, left: -(w - width) * focus, top: -(h - height) / 2 }} />
      </Animated.View>
    </Animated.View>
  );
}

/** The website's eyebrow: a glowing dot and a tracked, upper-case label. */
export function Eyebrow({ children, tone = color.accentSoft }: { children: ReactNode; tone?: string }) {
  return (
    <View style={s.eyebrow}>
      <View style={[s.dot, { backgroundColor: tone, shadowColor: tone }]} />
      <Text style={[s.eyebrowText, { color: tone }]}>{children}</Text>
    </View>
  );
}

/** Headline whose words rise into place one after another (static under Reduce Motion). */
export function RiseTitle({ text, style, accent }: { text: string; style?: StyleProp<TextStyle>; accent?: string }) {
  const reduce = useReduceMotion();
  const words = text.split(" ");
  const [t] = useState(() => words.map(() => new Animated.Value(0)));
  useEffect(() => {
    if (reduce) return t.forEach((v) => v.setValue(1));
    Animated.stagger(
      55,
      t.map((v) => Animated.timing(v, { toValue: 1, duration: DURATION.enter + 200, easing: EASE_OUT, useNativeDriver: !isWeb })),
    ).start();
  }, [t, reduce]);
  return (
    <View style={s.rise} accessible accessibilityRole="header" accessibilityLabel={text}>
      {words.map((w, i) => (
        <Animated.Text
          key={i}
          style={[type.title, style, w === accent && { color: color.accentSoft }, { opacity: t[i], transform: [{ translateY: t[i].interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}
        >
          {w}
          {i < words.length - 1 ? " " : ""}
        </Animated.Text>
      ))}
    </View>
  );
}

/**
 * Inner screens' opening, in the website's PageHero language: photo plane, scrim behind
 * the copy, eyebrow and word-rise headline; the copy lifts and fades as it scrolls away.
 * Place it first in the scroll content; `bleed` is that content's side padding.
 */
export function PhotoHeader({ photo, eyebrow, title, lead, scrollY, height = 270, focus, opacity, bleed = 20, children }: { photo: Photo; eyebrow: string; title: string; lead?: string; scrollY?: Animated.Value; height?: number; focus?: number; opacity?: number; bleed?: number; children?: ReactNode }) {
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const w = Math.min(width, 620 + 2 * bleed);
  const copy =
    scrollY && !reduce
      ? {
          opacity: scrollY.interpolate({ inputRange: [height * 0.25, height * 0.8], outputRange: [1, 0], extrapolate: "clamp" }),
          transform: [{ translateY: scrollY.interpolate({ inputRange: [0, height], outputRange: [0, -48], extrapolate: "clamp" }) }],
        }
      : null;
  return (
    <View style={{ marginHorizontal: -bleed, minHeight: height, justifyContent: "flex-end", paddingHorizontal: bleed, paddingBottom: 18 }}>
      <PhotoPlane photo={photo} width={w} height={height} focus={focus} opacity={opacity} scrollY={scrollY} />
      <View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, width: w, height }, gradient(BOTTOM_SCRIM)]} />
      <Animated.View style={copy}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <View style={{ marginTop: 10 }}>
          <RiseTitle text={title} />
        </View>
        {lead ? <Text style={s.lead}>{lead}</Text> : null}
        {children}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  eyebrow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, shadowOpacity: 0.9, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
  eyebrowText: { ...font.bodySemi, fontSize: 11.5, letterSpacing: 1.4, textTransform: "uppercase" },
  rise: { flexDirection: "row", flexWrap: "wrap" },
  lead: { ...type.small, color: color.inkMuted, marginTop: 8, maxWidth: 520 },
});
